-- Reopen cleanup, tightened: find the next copy by an explicit link, not by matching fields.
--
-- 20261212's tasks_after_reopen matched the copy on title, creator and due date, read from the
-- row being updated, and ran as SECURITY DEFINER. Anyone in the household who could edit a
-- shared, finished repeating task could rewrite those fields in the same update (created_by was
-- not locked) to point the delete at someone else's private task, past RLS. Now:
--
--   * tasks.spawned_from links each auto-created copy to the task whose completion made it.
--     Only the database sets it: values written by clients are ignored.
--   * Reopening deletes only `spawned_from = old.id` (still open and never edited), and runs
--     with the caller's rights, so private-task RLS applies to the delete as well.
--   * created_by can't be changed after insert (nothing in the app or connector changes it).
--
-- Copies made before this migration have no link, so reopening their original leaves them be.

alter table public.tasks
  add column if not exists spawned_from uuid references public.tasks(id) on delete set null;
create index if not exists tasks_spawned_from_idx on public.tasks (spawned_from) where spawned_from is not null;

-- Before write: as before, plus created_by is fixed after insert and spawned_from is
-- server-only (only the spawn insert, which runs inside tasks_after_update, may set it).
create or replace function public.tasks_before_write()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
declare uid uuid := (select auth.uid()); picked_ok boolean := false;
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
  end if;
  if pg_trigger_depth() <= 1 then
    new.spawned_from := case when tg_op = 'UPDATE' then old.spawned_from else null end;
  end if;
  if new.is_private then
    if exists (select 1 from public.household_members d
               where d.user_id = new.created_by and d.household_id = new.household_id and d.role = 'device') then
      new.is_private := false;
    else
      new.assignee_id := new.created_by;
    end if;
  end if;
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then
    new.completed_at := now();
    if new.completed_by is not null and exists (
         select 1 from public.household_members d
         where d.user_id = uid and d.household_id = new.household_id and d.role = 'device')
       and exists (
         select 1 from public.household_members p
         where p.user_id = new.completed_by and p.household_id = new.household_id and p.role <> 'device') then
      picked_ok := true;
    end if;
    if not picked_ok then new.completed_by := coalesce(uid, new.assignee_id); end if;
  elsif tg_op = 'UPDATE' and new.status <> 'done' and old.status = 'done' then
    new.completed_at := null;
    new.completed_by := null;
  end if;
  return new;
end;
$function$;

-- After update: unchanged, except the next copy records which task it came from.
create or replace function public.tasks_after_update()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare tz text; local_now timestamp; d date; streak int := 0; i int;
begin
  if new.status = 'done' and old.status <> 'done' and new.completed_by is not null then
    perform public.check_task_count_badges(new.household_id, new.completed_by);
    select timezone into tz from public.households where id = new.household_id;
    local_now := now() at time zone coalesce(tz, 'Europe/Copenhagen');
    if extract(hour from local_now) < 8 then perform public.award_badge(new.household_id, new.completed_by, 'early_bird'); end if;
    if extract(hour from local_now) >= 22 then perform public.award_badge(new.household_id, new.completed_by, 'night_owl'); end if;
    d := local_now::date;
    for i in 0..6 loop
      exit when not exists (
        select 1 from public.tasks
        where household_id = new.household_id and completed_by = new.completed_by and status = 'done'
          and (completed_at at time zone coalesce(tz, 'Europe/Copenhagen'))::date = d - i);
      streak := streak + 1;
    end loop;
    if streak >= 3 then perform public.award_badge(new.household_id, new.completed_by, 'streak_3'); end if;
    if streak >= 7 then perform public.award_badge(new.household_id, new.completed_by, 'streak_7'); end if;
    if not exists (select 1 from public.tasks where household_id = new.household_id and status <> 'done' and not is_private)
       and (select count(*) from public.tasks where household_id = new.household_id and status = 'done') >= 5 then
      perform public.award_badge(new.household_id, null, 'clean_slate');
    end if;
    if new.repeat is not null then
      insert into public.tasks (household_id, title, notes, status, assignee_id, due_date, repeat, priority, created_by, position, is_private, spawned_from)
      values (new.household_id, new.title, new.notes, 'todo', new.assignee_id,
        (coalesce(new.due_date, current_date) + public.task_repeat_interval(new.repeat))::date,
        new.repeat, new.priority, new.created_by, new.position, new.is_private, new.id);
    end if;
  end if;
  if old.assignee_id is null and new.assignee_id is not null
     and new.assignee_id = (select auth.uid()) and new.status <> 'done' then
    perform public.award_badge(new.household_id, new.assignee_id, 'claimer');
  end if;
  return new;
end;
$function$;

-- Reopen: remove only the linked, untouched copy, with the caller's own rights (RLS applies).
create or replace function public.tasks_after_reopen()
 returns trigger
 language plpgsql
 security invoker
 set search_path to ''
as $function$
begin
  delete from public.tasks c
  where c.spawned_from = old.id
    and c.status <> 'done'
    and c.updated_at = c.created_at;
  return new;
end;
$function$;

revoke execute on function public.tasks_after_reopen() from anon, authenticated, public;
