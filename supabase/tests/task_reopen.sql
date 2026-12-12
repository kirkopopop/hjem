-- Repeating task: finish, then reopen. The next copy made on finishing must disappear.
-- Runs as one DO block that ALWAYS ends in an exception, so nothing is kept; the
-- exception text is the result.
--
-- Pass: {"after_done": 2, "after_reopen": 1}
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
  t uuid;
  done_count int; reopen_count int;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', member, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  insert into public.tasks (household_id, title, repeat, due_date, created_by)
  values (hh, 'reopen probe', 'weekly', current_date, member) returning id into t;

  -- Finish it: the original plus its next copy.
  update public.tasks set status = 'done', completed_by = member where id = t;
  select count(*) into done_count from public.tasks where household_id = hh and title = 'reopen probe';

  -- Reopen it: the untouched copy goes.
  update public.tasks set status = 'todo' where id = t;
  select count(*) into reopen_count from public.tasks where household_id = hh and title = 'reopen probe';

  raise exception 'RESULT %', jsonb_build_object('after_done', done_count, 'after_reopen', reopen_count);
end $$;
