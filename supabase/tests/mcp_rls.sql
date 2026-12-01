-- RLS check for the Claude connector. Runs as one DO block that ALWAYS ends in an
-- exception, so everything it inserts is rolled back; the exception text is the result.
--
-- It plants a second household with one row in every table the connector reads or
-- writes, then switches to the `authenticated` role as a real member of the first
-- household (exactly how the connector's queries run: anon key + that person's JWT)
-- and counts what is visible. Pass: every "other_*" count is 0, "kr_tables" is 0.
--
-- Usage: replace :member_id with a real household member's auth user id, then run
-- the whole file in the Supabase SQL editor (or via the Supabase MCP execute_sql).
do $$
declare
  member uuid := ':member_id';
  other uuid := gen_random_uuid();
  baby uuid := gen_random_uuid();
  result jsonb;
  writes int;
begin
  -- 1. As the table owner (bypasses RLS): a household the member does not belong to.
  insert into households (id, name) values (other, 'RLS probe (rolled back)');
  insert into tasks (household_id, title) values (other, 'probe task');
  insert into meals (household_id, date, title) values (other, current_date, 'probe meal');
  insert into grocery_items (household_id, name) values (other, 'probe item');
  insert into wishlist_items (household_id, title) values (other, 'probe wish');
  insert into purchases (household_id, name) values (other, 'probe purchase');
  insert into babies (id, household_id, name, birth_date) values (baby, other, 'probe', current_date);
  insert into baby_events (household_id, baby_id, kind, started_at) values (other, baby, 'note', now());

  -- 2. Become the member, the way PostgREST does for the connector's requests.
  perform set_config('request.jwt.claims', json_build_object('sub', member, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  -- 3. Can they change the other household's rows? (RLS makes this a silent 0-row update.)
  update tasks set title = 'hijacked' where household_id = other;
  get diagnostics writes = row_count;

  -- 4. What can they see?
  select jsonb_build_object(
    'other_households', (select count(*) from households where id = other),
    'other_tasks',      (select count(*) from tasks where household_id = other),
    'other_meals',      (select count(*) from meals where household_id = other),
    'other_groceries',  (select count(*) from grocery_items where household_id = other),
    'other_wishes',     (select count(*) from wishlist_items where household_id = other),
    'other_purchases',  (select count(*) from purchases where household_id = other),
    'other_babies',     (select count(*) from babies where household_id = other),
    'other_baby_events',(select count(*) from baby_events where household_id = other),
    'other_writes',     writes,
    'own_tasks',        (select count(*) from tasks),
    'own_baby_events',  (select count(*) from baby_events),
    'kr_tables',        (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
                          where c.relname like 'kr\_%' and n.nspname not in ('pg_catalog', 'information_schema'))
  ) into result;

  raise exception 'RLS_RESULT %', result;
end $$;
