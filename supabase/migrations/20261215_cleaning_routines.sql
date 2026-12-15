-- Cleaning routines on chosen purchases ("Wash the tank", every week). A purchase without
-- routines isn't tracked. The next due date is never stored: it is last_done_on + every.

-- Lets a routine point at (purchase, household) together, so it can't sit on another household's item.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'purchases_id_household_key') then
    alter table public.purchases add constraint purchases_id_household_key unique (id, household_id);
  end if;
end $$;

create table if not exists public.cleaning_routines (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  purchase_id uuid not null,
  title text not null check (char_length(title) between 1 and 120),
  every text not null check (every in ('daily', 'weekly', 'monthly') or every ~ '^[1-9][0-9]{0,2}[dwmy]$'),
  last_done_on date not null default current_date,
  last_done_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (purchase_id, household_id) references public.purchases (id, household_id) on delete cascade
);
create index if not exists cleaning_routines_household_idx on public.cleaning_routines (household_id);
create index if not exists cleaning_routines_purchase_idx on public.cleaning_routines (purchase_id, household_id);

alter table public.cleaning_routines enable row level security;

drop policy if exists "cleaning: members read" on public.cleaning_routines;
create policy "cleaning: members read" on public.cleaning_routines for select to authenticated
  using (public.is_household_member(household_id));
drop policy if exists "cleaning: members insert" on public.cleaning_routines;
create policy "cleaning: members insert" on public.cleaning_routines for insert to authenticated
  with check (public.is_household_member(household_id));
drop policy if exists "cleaning: members update" on public.cleaning_routines;
create policy "cleaning: members update" on public.cleaning_routines for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
drop policy if exists "cleaning: members delete" on public.cleaning_routines;
create policy "cleaning: members delete" on public.cleaning_routines for delete to authenticated
  using (public.is_household_member(household_id));

drop trigger if exists cleaning_routines_touch on public.cleaning_routines;
create trigger cleaning_routines_touch before update on public.cleaning_routines
  for each row execute function public.touch_updated_at();

-- Live sync across phones and the wall tablet.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'cleaning_routines') then
    alter publication supabase_realtime add table public.cleaning_routines;
  end if;
end $$;
