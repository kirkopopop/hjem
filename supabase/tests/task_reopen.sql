-- Repeating task: finish, then reopen. The next copy made on finishing must disappear,
-- and clients must not be able to steer which row that is. Runs as one DO block that
-- ALWAYS ends in an exception, so nothing is kept; the exception text is the result.
--
-- Pass: {"after_done": 2, "copy_linked": true, "after_reopen": 1, "forged_link_kept": false, "created_by_locked": true}
--
-- (The "an edited copy stays" rule relies on updated_at moving past created_at, which
-- can't happen inside one transaction because now() is fixed; check that one by hand.)
--
-- Usage: replace :household_id and :member_id with a real household and one of its
-- (non-device) members, then run in the Supabase SQL editor or via execute_sql.
do $$
declare
  hh uuid := ':household_id';
  member uuid := ':member_id';
  t uuid; forged uuid;
  done_count int; reopen_count int; linked boolean; forged_kept boolean; creator uuid;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', member, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  insert into public.tasks (household_id, title, repeat, due_date, created_by)
  values (hh, 'reopen probe', 'weekly', current_date, member) returning id into t;

  -- Finish it: the original plus its next copy, linked back to it.
  update public.tasks set status = 'done', completed_by = member where id = t;
  select count(*) into done_count from public.tasks where household_id = hh and title = 'reopen probe';
  select exists (select 1 from public.tasks where spawned_from = t) into linked;

  -- Reopen it: the untouched copy goes.
  update public.tasks set status = 'todo' where id = t;
  select count(*) into reopen_count from public.tasks where household_id = hh and title = 'reopen probe';

  -- A client can't set the link itself, on insert or update.
  insert into public.tasks (household_id, title, created_by, spawned_from)
  values (hh, 'reopen probe forged', member, t) returning id into forged;
  update public.tasks set spawned_from = t where id = forged;
  select spawned_from is not null into forged_kept from public.tasks where id = forged;

  -- Nor change who created a task.
  update public.tasks set created_by = gen_random_uuid() where id = t;
  select created_by into creator from public.tasks where id = t;

  raise exception 'RESULT %', jsonb_build_object(
    'after_done', done_count, 'copy_linked', linked, 'after_reopen', reopen_count,
    'forged_link_kept', forged_kept, 'created_by_locked', creator = member);
end $$;
