-- Habits: privacy between housemates, the day rules, streaks and badges. Runs as one DO block that
-- ALWAYS ends in an exception, so everything it does is rolled back; the exception text is the result.
-- Pass: "HABITS_RESULT all passed". A failed check stops it with "FAILED: <what>".
--
-- Usage: replace :member_id, :other_id and :device_id with the auth user ids of two members and the wall
-- display of one household, then run the whole file (SQL editor, or the Supabase MCP execute_sql).
do $$
declare
  me uuid := ':member_id';
  other uuid := ':other_id';
  device uuid := ':device_id';
  hid uuid;
  today date;
  water uuid; meds uuid; avoid uuid; gym uuid;
  r jsonb;
  n int;
  s record;
begin
  select household_id into hid from household_members where user_id = me;
  delete from badges where badge_key like 'habit%';
  delete from habits where user_id in (me, other, device);

  -- ── As me, the way the app and the connector run ──
  perform set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  insert into habit_settings (user_id, timezone) values (me, 'Pacific/Kiritimati') on conflict (user_id) do update set timezone = excluded.timezone;
  assert habit_today(me) = (now() at time zone 'Pacific/Kiritimati')::date, 'FAILED: the day follows the device zone';
  begin
    update habit_settings set timezone = 'Mars/Base' where user_id = me;
    raise exception 'FAILED: an unknown zone was accepted';
  exception when invalid_parameter_value then null; end;
  update habit_settings set timezone = 'Europe/Copenhagen' where user_id = me;
  today := habit_today(me);

  insert into habits (name, kind, target, unit) values ('Water', 'count', 8, 'glasses') returning id into water;
  insert into habits (name, kind, target, doses) values ('Medicine', 'check', 2, '[{"id":"a","label":"Morning","time":"08:00"},{"id":"b","label":"Evening","time":""}]') returning id into meds;
  insert into habits (name, kind) values ('No fast food', 'avoid') returning id into avoid;
  insert into habits (name, kind, days) values ('Gym', 'count', array[(extract(isodow from today + 1))::smallint]) returning id into gym;

  -- Logging
  r := log_habit(water, 'add');
  assert r ->> 'amount' = '1' and r ->> 'state' = 'open', 'FAILED: +1';
  r := log_habit(water, 'add', -5);
  assert r ->> 'amount' = '0', 'FAILED: never below zero';
  r := log_habit(water, 'add', 8);
  assert r ->> 'state' = 'done' and r ->> 'streak' = '1', 'FAILED: done at the target';
  r := log_habit(meds, 'check');
  assert r -> 'doses_done' = '["a"]' and r ->> 'state' = 'open', 'FAILED: one of two doses';
  r := log_habit(meds, 'check', null, 'a');
  assert r ->> 'amount' = '1', 'FAILED: the same dose twice counts once';
  r := log_habit(meds, 'check');
  assert r ->> 'state' = 'done', 'FAILED: both doses';
  r := log_habit(meds, 'uncheck', null, 'a');
  assert r -> 'doses_done' = '["b"]' and r ->> 'state' = 'open', 'FAILED: uncheck one dose';
  r := log_habit(avoid, 'slip', null, null, null, 'Airport burger');
  assert r ->> 'state' = 'missed' and r ->> 'note' = 'Airport burger', 'FAILED: slip with a note';
  r := log_habit(avoid, 'clear');
  assert r ->> 'state' = 'open' and r ->> 'note' is null, 'FAILED: undo a slip';
  begin
    perform log_habit(water, 'add', 1, null, today + 1);
    raise exception 'FAILED: logged tomorrow';
  exception when raise_exception then if sqlerrm like 'FAILED%' then raise; end if; end;
  begin
    perform log_habit(water, 'slip');
    raise exception 'FAILED: slipped on a count habit';
  exception when raise_exception then if sqlerrm like 'FAILED%' then raise; end if; end;
  assert (select count(*) from habits_today()) = 3, 'FAILED: today lists only what is scheduled today';
  assert (select count(*) from habits_today(null, true)) = 4, 'FAILED: p_all lists the rest too';
  begin
    insert into habits (user_id, name, kind) values (other, 'Planted', 'avoid');
    raise exception 'FAILED: made a habit for somebody else';
  exception when insufficient_privilege then null; end;
  begin
    insert into habit_rules values (water, me, today - 3, 1, '{1}', false);
    raise exception 'FAILED: rules can be rewritten by hand';
  exception when insufficient_privilege then null; end;
  begin
    delete from habits where id = water;
    raise exception 'FAILED: habits can be deleted';
  exception when insufficient_privilege then null; end;

  -- ── History: as the owner, pretend all this began 40 days ago ──
  perform set_config('role', 'postgres', true);
  update habit_rules set from_day = today - 40 where user_id = me;
  assert (select count(*) from badges where user_id = me and badge_key = 'habit_first') = 1, 'FAILED: first-habit badge';
  -- Water: done on the 10 days before today except 6 days ago; and today (above).
  insert into habit_logs (habit_id, user_id, day, amount) select water, me, today - i, 8 from generate_series(1, 10) i where i <> 6;
  select * into s from habit_streaks(me) where habit_id = water;
  assert s.current = 6 and s.best = 6, format('FAILED: streak around a missed day (%s, %s)', s.current, s.best);
  -- A paused stretch in place of the missed day bridges it: 4 + 5 + today.
  insert into habit_rules values (water, me, today - 6, 8, '{1,2,3,4,5,6,7}', true), (water, me, today - 5, 8, '{1,2,3,4,5,6,7}', false);
  select * into s from habit_streaks(me) where habit_id = water;
  assert s.current = 10, format('FAILED: a pause must not break a streak (%s)', s.current);
  -- Only scheduled days count: tomorrow's weekday fell on 6, 13, 20, 27, 34 days ago.
  insert into habit_logs (habit_id, user_id, day, amount) select gym, me, today - i, 1 from unnest(array[6, 13, 20]) i;
  select * into s from habit_streaks(me) where habit_id = gym;
  assert s.current = 3 and s.best = 3, format('FAILED: unscheduled days must not break a streak (%s)', s.current);
  -- Avoid: 40 clean days, then a slip 10 days ago leaves 9 and 30.
  select * into s from habit_streaks(me) where habit_id = avoid;
  assert s.current = 40, format('FAILED: clean days count without logging, today not yet (%s)', s.current);
  insert into habit_logs (habit_id, user_id, day, amount) values (avoid, me, today - 10, 1);
  select * into s from habit_streaks(me) where habit_id = avoid;
  assert s.current = 9 and s.best = 30, format('FAILED: a slip restarts the streak (%s, %s)', s.current, s.best);

  perform set_config('role', 'authenticated', true);
  -- A higher target from today on leaves the past as it was.
  update habits set target = 10 where id = water;
  assert (select state from habit_day_states(me, today, today) where habit_id = water) = 'open', 'FAILED: the new target applies today';
  assert (select state from habit_day_states(me, today - 1, today - 1) where habit_id = water) = 'done', 'FAILED: yesterday keeps its target';
  -- Pause hides it from today; resuming brings it back. Archive likewise.
  update habits set paused_at = now() where id = water;
  assert not exists (select 1 from habits_today() t where t.id = water), 'FAILED: a paused habit is not asked for';
  update habits set paused_at = null where id = water;
  assert exists (select 1 from habits_today() t where t.id = water), 'FAILED: a resumed habit is back';
  -- Yesterday can still be put right, and reaching 30 days earns the badges.
  r := log_habit(meds, 'check', null, null, today - 1);
  assert r ->> 'day' = (today - 1)::text and r ->> 'amount' = '1', 'FAILED: log yesterday';
  assert (select count(*) from badges where user_id = me and badge_key in ('habit_streak_7', 'habit_streak_30')) = 2, 'FAILED: streak badges';

  -- ── As my housemate: nothing of mine, by any route ──
  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  assert (select count(*) from habits) + (select count(*) from habit_logs) + (select count(*) from habit_rules)
       + (select count(*) from habit_settings where user_id = me) = 0, 'FAILED: a housemate can read my habits';
  assert (select count(*) from habit_day_states(me, today - 40, today)) + (select count(*) from habit_streaks(me)) = 0, 'FAILED: a housemate can ask for my days';
  assert (select count(*) from badges where badge_key like 'habit%') = 0, 'FAILED: a housemate can see my habit badges';
  assert (select count(*) from badges where user_id = me) > 0 or not exists (select 1 from badges), 'FAILED: ordinary badges are still shared';
  update habits set name = 'hijacked' where id = water;
  get diagnostics n = row_count;
  assert n = 0, 'FAILED: a housemate can change my habit';
  begin
    perform log_habit(water, 'add');
    raise exception 'FAILED: a housemate can log my habit';
  exception when raise_exception then if sqlerrm like 'FAILED%' then raise; end if; end;
  begin
    insert into habit_logs (habit_id, user_id, day, amount) values (water, other, today - 15, 1);
    raise exception 'FAILED: a housemate can log against my habit directly';
  exception when foreign_key_violation then null; end;

  -- ── The wall tablet has no habits at all ──
  perform set_config('request.jwt.claims', json_build_object('sub', device, 'role', 'authenticated')::text, true);
  assert (select count(*) from habits) + (select count(*) from badges where badge_key like 'habit%') = 0, 'FAILED: the wall display can see habits';
  begin
    insert into habits (name, kind) values ('On the wall', 'avoid');
    raise exception 'FAILED: the wall display made a habit';
  exception when insufficient_privilege then null; end;

  raise exception 'HABITS_RESULT all passed';
end $$;
