-- Habit reminders: when a dose is announced, only once, and only to its owner's phones. Runs as one DO
-- block that ALWAYS ends in an exception, so everything it does is rolled back (nothing is sent: it never
-- calls send_habit_reminders). Pass: "REMINDERS_RESULT all passed".
--
-- Usage: as habits.sql: replace :member_id, :other_id and :device_id, then run the whole file.
do $$
declare
  me uuid := ':member_id';
  other uuid := ':other_id';
  device uuid := ':device_id';
  zone text;
  meds uuid;
  later text;
  key text := rpad('B', 87, 'x');
  secret text := rpad('a', 22, 'x');
  mine text := 'https://fcm.googleapis.com/fcm/send/hjem-test';
  r record;
begin
  -- A zone where it is about noon now, so "in five minutes" is still today.
  select z.name into zone from pg_timezone_names z where z.name like 'Etc/GMT%' and extract(hour from now() at time zone z.name) = 12 limit 1;
  later := to_char(now() at time zone zone + interval '5 minutes', 'HH24:MI');

  perform set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  insert into habit_settings (user_id, timezone) values (me, zone) on conflict (user_id) do update set timezone = excluded.timezone;
  insert into habits (name, kind, target, doses) values ('Reminder test', 'check', 2,
    jsonb_build_array(jsonb_build_object('id', 'a', 'label', 'Noon', 'time', later), jsonb_build_object('id', 'b', 'label', '', 'time', ''))) returning id into meds;
  insert into habits (name, kind, target, doses) values ('Reminder test, passed', 'check', 1,
    jsonb_build_array(jsonb_build_object('id', 'a', 'label', '', 'time', to_char(now() at time zone zone - interval '5 minutes', 'HH24:MI'))));

  -- Phones
  perform save_push_device(mine, key, secret);
  perform save_push_device(mine, key, secret);
  assert (select count(*) from push_devices where endpoint = mine) = 1, 'FAILED: one row per phone';
  begin
    perform save_push_device('https://example.com/steal', key, secret);
    raise exception 'FAILED: the server can be pointed at any address';
  exception when check_violation then null; end;
  begin
    perform save_push_device('https://fcm.googleapis.com.example.com/x', key, secret);
    raise exception 'FAILED: a look-alike address was accepted';
  exception when check_violation then null; end;
  begin
    perform claim_habit_reminders();
    raise exception 'FAILED: anyone signed in can claim reminders';
  exception when insufficient_privilege then null; end;
  begin
    perform count(*) from habit_reminders_sent;
    raise exception 'FAILED: the sent list is readable';
  exception when insufficient_privilege then null; end;

  -- Timing
  perform set_config('role', 'postgres', true);
  assert not exists (select 1 from habit_reminders_due(now()) d where d.user_id = me), 'FAILED: too early, or a time that had passed when it was set';
  select * into r from habit_reminders_due(now() + interval '6 minutes') d where d.user_id = me;
  assert r.habit_id = meds and r.dose = 'a' and r.label = 'Noon' and r.dose_time = later, 'FAILED: due once its time has come';
  assert not exists (select 1 from habit_reminders_due(now() + interval '70 minutes') d where d.user_id = me), 'FAILED: an hour late is too late';

  -- Only once
  assert (select count(*) from claim_habit_reminders(now() + interval '6 minutes') c where c.habit_id = meds and c.endpoint = mine) = 1, 'FAILED: claimed for the phone';
  assert not exists (select 1 from claim_habit_reminders(now() + interval '7 minutes') c where c.habit_id = meds), 'FAILED: announced twice';
  delete from habit_reminders_sent where habit_id = meds;
  assert exists (select 1 from habit_reminders_due(now() + interval '8 minutes') d where d.habit_id = meds), 'FAILED: a failed send can be tried again';

  -- Not when it is done, paused or archived
  perform set_config('role', 'authenticated', true);
  perform log_habit(meds, 'check', null, 'a');
  perform set_config('role', 'postgres', true);
  assert not exists (select 1 from habit_reminders_due(now() + interval '6 minutes') d where d.habit_id = meds), 'FAILED: reminded of a dose already taken';
  perform set_config('role', 'authenticated', true);
  perform log_habit(meds, 'uncheck', null, 'a');
  update habits set paused_at = now() where id = meds;
  perform set_config('role', 'postgres', true);
  assert not exists (select 1 from habit_reminders_due(now() + interval '6 minutes') d where d.habit_id = meds), 'FAILED: reminded while paused';
  perform set_config('role', 'authenticated', true);
  update habits set paused_at = null, days = array[(extract(isodow from (now() at time zone zone)::date + 1))::smallint] where id = meds;
  perform set_config('role', 'postgres', true);
  assert not exists (select 1 from habit_reminders_due(now() + interval '6 minutes') d where d.habit_id = meds), 'FAILED: reminded on a day off';

  -- A housemate sees no phone of mine; signing in on it moves it to them
  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  assert not exists (select 1 from push_devices where endpoint = mine), 'FAILED: a housemate can see my phone';
  delete from push_devices where endpoint = mine;
  perform set_config('role', 'postgres', true);
  assert exists (select 1 from push_devices where endpoint = mine and user_id = me), 'FAILED: a housemate can switch my reminders off';
  perform set_config('role', 'authenticated', true);
  perform save_push_device(mine, key, secret);
  perform set_config('role', 'postgres', true);
  assert (select user_id from push_devices where endpoint = mine) = other, 'FAILED: a phone belongs to who signed in last';

  -- The wall display takes none
  perform set_config('request.jwt.claims', json_build_object('sub', device, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    perform save_push_device('https://fcm.googleapis.com/fcm/send/hjem-wall', key, secret);
    raise exception 'FAILED: the wall display gets reminders';
  exception when insufficient_privilege then null; end;

  raise exception 'REMINDERS_RESULT all passed';
end $$;
