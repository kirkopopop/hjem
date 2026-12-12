-- Reopening a finished repeating task takes back the next copy that finishing it created.
--
-- tasks_after_update() inserts the next occurrence the moment a repeating task is marked
-- done. Unticking it (by mistake, or Undo) used to leave that copy behind, so the chore
-- showed up twice. This runs for every client (app, wall tablet, Claude connector).
--
-- Only the copy that is still exactly as it was created is removed: same household, title,
-- repeat, creator and due date as the spawn would have, still open, and never edited since
-- (updated_at = created_at). If someone already changed or finished it, it stays.

create or replace function public.tasks_after_reopen()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  delete from public.tasks t
  where t.id = (
    select c.id from public.tasks c
    where c.household_id = new.household_id
      and c.id <> new.id
      and c.title = new.title
      and c.repeat = old.repeat
      and c.created_by is not distinct from new.created_by
      and c.status <> 'done'
      and c.created_at >= old.completed_at
      and c.updated_at = c.created_at
      and c.due_date = (coalesce(old.due_date, old.completed_at::date) + public.task_repeat_interval(old.repeat))::date
    order by c.created_at
    limit 1
  );
  return new;
end;
$function$;

drop trigger if exists tasks_after_reopen on public.tasks;
create trigger tasks_after_reopen
  after update of status on public.tasks
  for each row
  when (old.status = 'done' and new.status <> 'done' and old.repeat is not null and old.completed_at is not null)
  execute function public.tasks_after_reopen();

revoke execute on function public.tasks_after_reopen() from anon, authenticated, public;
