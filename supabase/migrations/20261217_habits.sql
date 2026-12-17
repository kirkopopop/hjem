-- Personal habits: private to the person who made them, unlike tasks, which belong to the household.
-- The day rules (what counts, streaks, pauses) live here, once, so Home, My habits, the Claude
-- connector and a later home-screen widget all read the same answer:
--   habits_today()      today's habits with progress, in one call
--   log_habit()         +1 / check / slip, atomically, returning the habit's new state
--   habit_day_states()  one row per habit per day, for the calendars
--   habit_streaks()     current and best streak

-- ───────────── Tables ─────────────

-- The wall tablet signs in as a member of its own; it never has habits.
create or replace function public.is_wall_display() returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.household_members m where m.user_id = (select auth.uid()) and m.role = 'device');
$$;
revoke execute on function public.is_wall_display() from public, anon;
grant execute on function public.is_wall_display() to authenticated;

create table if not exists public.habit_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  -- The zone of the device last used. Anything without a device clock (Claude) resets the day by it.
  timezone text,
  skipped_templates text[] not null default '{}'
);

create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  -- An emoji, or "pic:water" for a drawing in public/pics.
  icon text not null default 'pic:star' check (char_length(icon) between 1 and 32),
  kind text not null check (kind in ('count', 'check', 'avoid')),
  -- count: how much is enough; check: the number of doses; avoid: unused.
  target integer not null default 1 check (target between 1 and 100000),
  unit text not null default '' check (char_length(unit) <= 20),
  -- What one tap adds (1 glass, 250 ml).
  step integer not null default 1 check (step between 1 and 100000),
  -- check: [{"id": "a", "label": "Morning", "time": "08:00"}]; label and time may be empty.
  doses jsonb not null default '[]'::jsonb check (jsonb_typeof(doses) = 'array'),
  -- ISO weekdays it applies to, 1 = Monday.
  days smallint[] not null default '{1,2,3,4,5,6,7}' check (cardinality(days) between 1 and 7 and days <@ '{1,2,3,4,5,6,7}'::smallint[]),
  position double precision not null default 0,
  paused_at timestamptz,
  archived_at timestamptz,
  template text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (kind <> 'check' or (jsonb_array_length(doses) between 1 and 8 and target = jsonb_array_length(doses)))
);
create index if not exists habits_user_idx on public.habits (user_id, position);

-- What applied from which day. Pausing, changing the days or the target starts a new row,
-- so days already lived keep the rule they were lived under.
create table if not exists public.habit_rules (
  habit_id uuid not null,
  user_id uuid not null,
  from_day date not null,
  target integer not null,
  days smallint[] not null,
  paused boolean not null default false,
  primary key (habit_id, from_day),
  foreign key (habit_id, user_id) references public.habits (id, user_id) on delete cascade
);

-- One row per habit per day. amount: the count, the number of doses taken, or 1 for a slip.
create table if not exists public.habit_logs (
  habit_id uuid not null,
  user_id uuid not null default auth.uid(),
  day date not null,
  amount integer not null default 0 check (amount between 0 and 100000),
  doses text[] not null default '{}',
  note text check (char_length(note) <= 300),
  updated_at timestamptz not null default now(),
  primary key (habit_id, day),
  foreign key (habit_id, user_id) references public.habits (id, user_id) on delete cascade
);
create index if not exists habit_logs_user_idx on public.habit_logs (user_id, day);

-- ───────────── Privacy: your own rows, nobody else's ─────────────

alter table public.habit_settings enable row level security;
alter table public.habits enable row level security;
alter table public.habit_rules enable row level security;
alter table public.habit_logs enable row level security;

-- No delete: habits are archived and logs go back to zero. (Realtime sends the key of a deleted
-- row to every subscriber without checking these policies, so a delete would not be private.)
revoke all on public.habit_settings, public.habits, public.habit_rules, public.habit_logs from anon, authenticated;
grant select, insert, update on public.habit_settings, public.habits, public.habit_logs to authenticated;
grant select on public.habit_rules to authenticated;

do $$
declare tbl text;
begin
  foreach tbl in array array['habit_settings', 'habits', 'habit_logs'] loop
    execute format('drop policy if exists "own: read" on public.%I', tbl);
    execute format('drop policy if exists "own: insert" on public.%I', tbl);
    execute format('drop policy if exists "own: update" on public.%I', tbl);
    execute format('create policy "own: read" on public.%I for select to authenticated using (user_id = (select auth.uid()) and not (select public.is_wall_display()))', tbl);
    execute format('create policy "own: insert" on public.%I for insert to authenticated with check (user_id = (select auth.uid()) and not (select public.is_wall_display()))', tbl);
    execute format('create policy "own: update" on public.%I for update to authenticated using (user_id = (select auth.uid()) and not (select public.is_wall_display())) with check (user_id = (select auth.uid()) and not (select public.is_wall_display()))', tbl);
  end loop;
end $$;
drop policy if exists "own: read" on public.habit_rules;
create policy "own: read" on public.habit_rules for select to authenticated
  using (user_id = (select auth.uid()) and not (select public.is_wall_display()));

-- Badges are shown to the whole household; the ones for habits only to their owner.
drop policy if exists "badges: members read" on public.badges;
create policy "badges: members read" on public.badges for select to authenticated
  using (
    public.is_household_member(household_id)
    and (badge_key not like 'habit\_%' or (user_id = (select auth.uid()) and not (select public.is_wall_display())))
  );

-- ───────────── Days and streaks ─────────────

/* Today for a person: their device's zone, else the household's. */
create or replace function public.habit_today(p_user uuid) returns date
language sql stable set search_path to '' as $$
  select (now() at time zone coalesce(
    (select s.timezone from public.habit_settings s where s.user_id = p_user),
    (select h.timezone from public.household_members m join public.households h on h.id = m.household_id where m.user_id = p_user limit 1),
    'Europe/Copenhagen'))::date;
$$;

/*
 * Every habit on every day from p_from to p_to, from the day the habit started up to today.
 *   done    reached, or got through the day without a slip
 *   missed  not reached, or slipped
 *   open    today, still undecided (for "avoid": clean so far)
 *   off     paused or not scheduled; never breaks a streak
 */
create or replace function public.habit_day_states(p_user uuid, p_from date, p_to date)
returns table (habit_id uuid, day date, state text, amount integer, target integer, doses text[], note text)
language sql stable set search_path to '' as $$
  with t as materialized (select public.habit_today(p_user) as today)
  select h.id, g.ts::date,
    case
      when h.kind <> 'avoid' and coalesce(l.amount, 0) >= r.target then 'done'
      when r.paused or not (extract(isodow from g.ts)::smallint = any (r.days)) then 'off'
      when h.kind = 'avoid' and coalesce(l.amount, 0) > 0 then 'missed'
      when g.ts::date >= t.today then 'open'
      when h.kind = 'avoid' then 'done'
      else 'missed'
    end,
    coalesce(l.amount, 0), r.target, coalesce(l.doses, '{}'), l.note
  from public.habits h
  cross join t
  cross join lateral (select min(x.from_day) as day from public.habit_rules x where x.habit_id = h.id) s
  cross join lateral generate_series(greatest(p_from, s.day)::timestamp, least(p_to, t.today)::timestamp, interval '1 day') g(ts)
  cross join lateral (
    select x.target, x.days, x.paused from public.habit_rules x
    where x.habit_id = h.id and x.from_day <= g.ts::date order by x.from_day desc limit 1
  ) r
  left join public.habit_logs l on l.habit_id = h.id and l.day = g.ts::date
  where h.user_id = p_user;
$$;

/* Days done in a row, counting scheduled days only. Today joins in once it is done. */
create or replace function public.habit_streaks(p_user uuid)
returns table (habit_id uuid, current integer, best integer)
language sql stable set search_path to '' as $$
  with days as (
    select d.habit_id, d.state, count(*) filter (where d.state = 'missed') over (partition by d.habit_id order by d.day) as run
    from public.habit_day_states(p_user, '-infinity'::date, 'infinity'::date) d
  ), runs as (
    select d.habit_id, d.run, count(*) filter (where d.state = 'done')::integer as n from days d group by 1, 2
  )
  select r.habit_id, (array_agg(r.n order by r.run desc))[1], max(r.n) from runs r group by 1;
$$;

/* The check-in list for one day (today by default). p_all adds the paused and unscheduled ones. */
create or replace function public.habits_today(p_day date default null, p_all boolean default false)
returns table (id uuid, name text, icon text, kind text, unit text, step integer, doses jsonb, "position" double precision,
  day date, state text, amount integer, target integer, doses_done text[], note text, streak integer, best_streak integer)
language sql stable set search_path to '' as $$
  with me as materialized (select (select auth.uid()) as uid),
  d as materialized (select me.uid, coalesce(p_day, public.habit_today(me.uid)) as day from me)
  select h.id, h.name, h.icon, h.kind, h.unit, h.step, h.doses, h.position,
    s.day, s.state, s.amount, s.target, s.doses, s.note, k.current, k.best
  from d
  join public.habits h on h.user_id = d.uid and h.archived_at is null
  join public.habit_day_states(d.uid, d.day, d.day) s on s.habit_id = h.id
  join public.habit_streaks(d.uid) k on k.habit_id = h.id
  where p_all or s.state <> 'off'
  order by h.position, h.created_at;
$$;

/*
 * Logs one thing and returns the habit's new state (a habits_today row).
 *   add      count: plus p_amount (one step by default; negative takes away)
 *   check    one dose: p_dose, or the next one not taken. uncheck takes it back
 *   slip     avoid: the day no longer counts
 *   note     only changes the note ('' removes it)
 *   clear    back to nothing logged that day
 */
create or replace function public.log_habit(
  p_habit_id uuid, p_action text, p_amount integer default null, p_dose text default null,
  p_day date default null, p_note text default null
) returns jsonb
language plpgsql set search_path to '' as $$
declare
  uid uuid := (select auth.uid());
  today date := public.habit_today(uid);
  d date := coalesce(p_day, today);
  h public.habits;
  l public.habit_logs;
  ids text[];
  pick text := p_dose;
  started date;
  result jsonb;
begin
  select * into h from public.habits where id = p_habit_id and user_id = uid and archived_at is null;
  if not found then raise exception 'habit not found'; end if;
  if d > today then raise exception 'that day has not come yet'; end if;
  select min(from_day) into started from public.habit_rules where habit_id = h.id;
  if d < started then raise exception '% was started on %', h.name, started; end if;
  if (p_action = 'add' and h.kind <> 'count') or (p_action in ('check', 'uncheck') and h.kind <> 'check') or (p_action = 'slip' and h.kind <> 'avoid')
     or p_action is null or p_action not in ('add', 'check', 'uncheck', 'slip', 'note', 'clear') then
    raise exception 'cannot "%" a habit of type "%"', p_action, h.kind;
  end if;

  -- Take the day's row first, so two quick taps (or a phone and a widget) add up.
  insert into public.habit_logs (habit_id, user_id, day) values (h.id, uid, d) on conflict (habit_id, day) do nothing;
  select * into l from public.habit_logs where habit_id = h.id and day = d for update;

  if p_action = 'add' then
    l.amount := greatest(0, least(100000, l.amount::bigint + coalesce(p_amount, h.step)))::integer;
  elsif p_action in ('check', 'uncheck') then
    select array_agg(x.value ->> 'id' order by x.ordinality) into ids from jsonb_array_elements(h.doses) with ordinality x;
    if pick is null and p_action = 'check' then
      select i into pick from unnest(ids) with ordinality u(i, n) where i <> all (l.doses) order by n limit 1;
    elsif pick is null then
      select i into pick from unnest(ids) with ordinality u(i, n) where i = any (l.doses) order by n desc limit 1;
    elsif pick <> all (ids) then
      raise exception 'no such dose';
    end if;
    if pick is not null then
      l.doses := array_remove(l.doses, pick);
      if p_action = 'check' then l.doses := l.doses || pick; end if;
      l.amount := cardinality(l.doses);
    end if;
  elsif p_action = 'slip' then
    l.amount := 1;
  elsif p_action = 'clear' then
    l.amount := 0;
    l.doses := '{}';
    l.note := null;
  end if;
  if p_note is not null and p_action <> 'clear' then l.note := nullif(btrim(p_note), ''); end if;

  update public.habit_logs set amount = l.amount, doses = l.doses, note = l.note where habit_id = h.id and day = d;
  select to_jsonb(t) into result from public.habits_today(d, true) t where t.id = h.id;
  return result;
end;
$$;

revoke execute on function public.habit_today(uuid), public.habit_day_states(uuid, date, date), public.habit_streaks(uuid),
  public.habits_today(date, boolean), public.log_habit(uuid, text, integer, text, date, text) from public, anon;
grant execute on function public.habit_today(uuid), public.habit_day_states(uuid, date, date), public.habit_streaks(uuid),
  public.habits_today(date, boolean), public.log_habit(uuid, text, integer, text, date, text) to authenticated;

-- ───────────── Triggers ─────────────

create or replace function public.habits_before_write() returns trigger
language plpgsql set search_path to '' as $$
begin
  if tg_op = 'UPDATE' and new.kind <> old.kind then raise exception 'a habit keeps its type; make a new one instead'; end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists habits_before_write on public.habits;
create trigger habits_before_write before insert or update on public.habits
  for each row execute function public.habits_before_write();

-- Starts a new rule today when what is expected changed. Several changes in a day share one row.
create or replace function public.habits_keep_rules() returns trigger
language plpgsql security definer set search_path to '' as $$
declare
  off boolean := new.paused_at is not null or new.archived_at is not null;
  last_day date;
begin
  if tg_op = 'UPDATE' and new.target = old.target and new.days = old.days
     and off = (old.paused_at is not null or old.archived_at is not null) then
    return null;
  end if;
  select max(from_day) into last_day from public.habit_rules where habit_id = new.id;
  insert into public.habit_rules (habit_id, user_id, from_day, target, days, paused)
  -- greatest(): after flying west, today can be earlier than the last change.
  values (new.id, new.user_id, greatest(public.habit_today(new.user_id), last_day), new.target, new.days, off)
  on conflict (habit_id, from_day) do update set target = excluded.target, days = excluded.days, paused = excluded.paused;
  return null;
end;
$$;
drop trigger if exists habits_keep_rules on public.habits;
create trigger habits_keep_rules after insert or update on public.habits
  for each row execute function public.habits_keep_rules();

drop trigger if exists habit_logs_touch on public.habit_logs;
create trigger habit_logs_touch before update on public.habit_logs
  for each row execute function public.touch_updated_at();

-- A zone Postgres does not know would break every "today", so it is refused here.
create or replace function public.habit_settings_check() returns trigger
language plpgsql set search_path to '' as $$
begin
  if new.timezone is not null then perform now() at time zone new.timezone; end if;
  return new;
end;
$$;
drop trigger if exists habit_settings_check on public.habit_settings;
create trigger habit_settings_check before insert or update on public.habit_settings
  for each row execute function public.habit_settings_check();

-- ───────────── Milestones (private badges) ─────────────

create or replace function public.check_habit_badges(uid uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare hid uuid; top integer;
begin
  select household_id into hid from public.household_members where user_id = uid limit 1;
  if hid is null then return; end if;
  if (select count(*) from public.badges where household_id = hid and user_id = uid and badge_key like 'habit\_%') >= 3 then return; end if;
  if exists (select 1 from public.habit_logs l join public.habits h on h.id = l.habit_id where l.user_id = uid and h.kind <> 'avoid' and l.amount > 0) then
    perform public.award_badge(hid, uid, 'habit_first');
  end if;
  select max(best) into top from public.habit_streaks(uid);
  if top >= 7 then perform public.award_badge(hid, uid, 'habit_streak_7'); end if;
  if top >= 30 then perform public.award_badge(hid, uid, 'habit_streak_30'); end if;
end;
$$;
revoke execute on function public.check_habit_badges(uuid) from public, anon, authenticated;

create or replace function public.habit_logs_after_write() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  perform public.check_habit_badges(new.user_id);
  return null;
end;
$$;
drop trigger if exists habit_logs_after_write on public.habit_logs;
create trigger habit_logs_after_write after update on public.habit_logs
  for each row when (new.amount > old.amount) execute function public.habit_logs_after_write();

-- "Avoid" streaks grow without anything being logged, so the app asks when it sees a long one.
create or replace function public.refresh_habit_badges() returns void
language sql security definer set search_path to '' as $$
  select public.check_habit_badges((select auth.uid()));
$$;
revoke execute on function public.refresh_habit_badges() from public, anon;
grant execute on function public.refresh_habit_badges() to authenticated;
revoke execute on function public.habits_before_write(), public.habits_keep_rules(), public.habit_settings_check(), public.habit_logs_after_write() from public, anon, authenticated;

-- Live sync between your own devices (realtime applies the policies above).
do $$
declare tbl text;
begin
  foreach tbl in array array['habits', 'habit_logs'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = tbl) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end $$;
