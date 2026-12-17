-- Phone notifications for the times set on yes/no habits.
--   cron, every minute -> send_habit_reminders() -> Edge Function habit-reminders, only if a dose is due
--   Edge Function      -> claim_habit_reminders(), then one encrypted push per phone

-- One row per browser that asked for reminders. The endpoint is the push service's address for it.
create table if not exists public.push_devices (
  -- Only real push services: the server posts to this address.
  endpoint text primary key check (char_length(endpoint) <= 1000 and endpoint ~
    '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/'),
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null check (char_length(p256dh) between 80 and 100),
  auth text not null check (char_length(auth) between 20 and 30),
  created_at timestamptz not null default now()
);
create index if not exists push_devices_user_idx on public.push_devices (user_id);

-- What has been sent, so no dose is announced twice. The time is part of the key: moving a dose
-- to later the same day reminds again.
create table if not exists public.habit_reminders_sent (
  habit_id uuid not null references public.habits(id) on delete cascade,
  day date not null,
  dose text not null,
  dose_time text not null,
  sent_at timestamptz not null default now(),
  primary key (habit_id, day, dose, dose_time)
);

alter table public.push_devices enable row level security;
alter table public.habit_reminders_sent enable row level security; -- no policies: server only
revoke all on public.push_devices, public.habit_reminders_sent from anon, authenticated;
grant select, delete on public.push_devices to authenticated;
grant select, insert, update, delete on public.push_devices, public.habit_reminders_sent to service_role;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'push_devices' and policyname = 'own: read') then
    create policy "own: read" on public.push_devices for select to authenticated using (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'push_devices' and policyname = 'own: delete') then
    create policy "own: delete" on public.push_devices for delete to authenticated using (user_id = (select auth.uid()));
  end if;
end $$;

/* Remembers this browser for the signed-in person. It moves with whoever signed in last, so a phone
   never gets the reminders of the person who used it before. */
create or replace function public.save_push_device(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if (select auth.uid()) is null or public.is_wall_display() then
    raise exception 'reminders are for people, not the wall display' using errcode = 'insufficient_privilege';
  end if;
  insert into public.push_devices (endpoint, user_id, p256dh, auth) values (p_endpoint, (select auth.uid()), p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;
revoke execute on function public.save_push_device(text, text, text) from public, anon;
grant execute on function public.save_push_device(text, text, text) to authenticated;

/*
 * Doses to announce now: the time has come (at most an hour ago, so an outage does not turn into
 * a pile of old reminders), not ticked off, not announced yet, on a day the habit applies.
 * A habit edited after the time has passed stays quiet about it.
 */
create or replace function public.habit_reminders_due(p_now timestamptz default now())
returns table (habit_id uuid, user_id uuid, name text, day date, dose text, label text, dose_time text)
language sql stable set search_path to '' as $$
  with doses as (
    select h.id, h.user_id, h.name, h.updated_at, z.zone, (p_now at time zone z.zone) as local_now,
      x.value ->> 'id' as dose, coalesce(x.value ->> 'label', '') as label,
      case when x.value ->> 'time' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then x.value ->> 'time' end as dose_time
    from public.habits h
    cross join lateral (select coalesce(
      (select s.timezone from public.habit_settings s where s.user_id = h.user_id),
      (select hh.timezone from public.household_members m join public.households hh on hh.id = m.household_id where m.user_id = h.user_id limit 1),
      'Europe/Copenhagen') as zone) z
    cross join lateral jsonb_array_elements(h.doses) x
    where h.kind = 'check' and h.paused_at is null and h.archived_at is null
      and exists (select 1 from public.push_devices p where p.user_id = h.user_id)
  ), due as (
    select d.*, d.local_now::date as day, d.local_now::date + d.dose_time::time as at from doses d where d.dose_time is not null
  )
  select d.id, d.user_id, d.name, d.day, d.dose, d.label, d.dose_time
  from due d
  join lateral public.habit_day_states(d.user_id, d.day, d.day) s on s.habit_id = d.id
  where d.at <= d.local_now and d.local_now < d.at + interval '1 hour'
    and d.updated_at <= d.at at time zone d.zone
    and s.state = 'open' and not (d.dose = any (s.doses))
    and not exists (
      select 1 from public.habit_reminders_sent r
      where r.habit_id = d.id and r.day = d.day and r.dose = d.dose and r.dose_time = d.dose_time
    );
$$;

/* Takes the due doses, so that no other run can, and says which phones to tell. */
create or replace function public.claim_habit_reminders(p_now timestamptz default now())
returns table (habit_id uuid, name text, day date, dose text, label text, dose_time text, endpoint text, p256dh text, auth text)
language sql volatile security definer set search_path to '' as $$
  with due as materialized (select * from public.habit_reminders_due(p_now)),
  taken as (
    insert into public.habit_reminders_sent (habit_id, day, dose, dose_time)
    select d.habit_id, d.day, d.dose, d.dose_time from due d
    on conflict do nothing returning *
  )
  select d.habit_id, d.name, d.day, d.dose, d.label, d.dose_time, p.endpoint, p.p256dh, p.auth
  from taken t
  join due d on d.habit_id = t.habit_id and d.dose = t.dose and d.dose_time = t.dose_time
  join public.push_devices p on p.user_id = d.user_id;
$$;

/* Every minute. Calls out only when there is something to send. */
create or replace function public.send_habit_reminders() returns void
language plpgsql set search_path to '' as $$
begin
  if exists (select 1 from public.habit_reminders_due()) then
    perform net.http_post(
      url := 'https://qseqzslzdqkgpyeylrbk.supabase.co/functions/v1/habit-reminders/send',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select value from public.app_secrets where name = 'cron_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 30000
    );
  end if;
end;
$$;

revoke execute on function public.habit_reminders_due(timestamptz), public.claim_habit_reminders(timestamptz), public.send_habit_reminders()
  from public, anon, authenticated;
revoke execute on function public.habit_reminders_due(timestamptz), public.send_habit_reminders() from service_role;
grant execute on function public.claim_habit_reminders(timestamptz) to service_role;

-- Scheduling under a name that exists replaces that job.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('hjem-habit-reminders', '* * * * *', 'select public.send_habit_reminders()');
    -- A run a minute adds up: keep a week of this job's log and of what was sent.
    perform cron.schedule('hjem-habit-reminders-tidy', '40 3 * * *', $job$
      delete from public.habit_reminders_sent where day < current_date - 7;
      delete from cron.job_run_details where end_time < now() - interval '7 days'
        and jobid in (select jobid from cron.job where jobname like 'hjem-habit-reminders%');
    $job$);
  end if;
end $$;
