\set ON_ERROR_STOP 1
create schema if not exists t;
create or replace function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;
grant usage on schema t to authenticated;
grant execute on all functions in schema t to authenticated;

-- birthdays
select t.ok(app.is_birthday('2000-02-29', '2027-02-28'), '29 Feb celebrated on 28 Feb');
select t.ok(not app.is_birthday('2000-02-29', '2028-02-28'), 'but not in a leap year');
insert into volunteers (code, full_name_ar, phone, email, main_committee, status, registered_at, birth_date) values
  ('B1', 'سارة أحمد', '01000000901', 'b1@test.com', 'تدريس', 'تحت المتابعة', now(), make_date(1999, extract(month from app.today())::int, extract(day from app.today())::int)),
  ('B2', 'اتش ار ب', '01000000902', 'b2@test.com', 'HR', 'مسئول', now(), null);
insert into committee_leaders (email, committee, full_name) values ('lead-b@test.com', 'تدريس', 'ليدر') on conflict do nothing;
select t.ok(app.birthday_greetings() >= 1, 'greetings sent');
select t.ok(exists (select 1 from notifications where recipient_email = 'b1@test.com' and title like 'كل سنة وإنت طيب يا سارة%'), 'volunteer greeted');
select t.ok(exists (select 1 from notifications where recipient_email = 'lead-b@test.com' and title like '%سارة أحمد%'), 'leader reminded');

-- class kinds
select t.ok(app.class_event('تدريس') = 'تدريس' and app.class_event('كورس') = 'كورس' and app.class_event('ندوة') = 'ندوة'
            and app.class_event('امتحان') = 'امتحان شهري' and app.class_event('ورشة') = 'ورشة فنية', 'kinds map to events');
select t.ok(not exists (select 1 from schedule_slots where kind in ('حصة', 'ورشة ثابتة')), 'old kinds renamed');
insert into schedule_slots (day, grade, subject, kind, starts_at, ends_at, status, volunteer_id)
select app.weekday_of(app.today()), '3 ب', 'ندوة الأسرة', 'ندوة', '10:00', '11:00', 'شغالة', id from volunteers where code = 'B1';
select students.ensure_sessions(app.today(), app.today());
update students.class_sessions set teacher_ids = array[(select id from volunteers where code = 'B1')] where subject = 'ندوة الأسرة';
update students.class_sessions set guardians_present = 12 where subject = 'ندوة الأسرة';
select t.ok((select status from students.class_sessions where subject = 'ندوة الأسرة') = 'اتعملت', 'families count records the class');
select t.ok((select event || '/' || beneficiaries from participations where subject = 'ندوة الأسرة') = 'ندوة/12', 'teacher recorded as ندوة with 12 present');

-- camps: none in the daily follow-up, no registration on the day, HR confirms
select set_config('request.jwt.claims', '{"email":"b1@test.com","role":"authenticated"}', false);
set role authenticated;
do $$ begin
  insert into participations (volunteer_id, activity_date, event, status) select id, app.today(), 'كامب', 'pending' from volunteers where code = 'B1';
  raise exception 'FAIL: camp in daily follow-up';
exception when check_violation then raise notice 'ok: camp refused in the follow-up';
end $$;
reset role;
select set_config('request.jwt.claims', '', false);
insert into camps (kind, title, camp_date, registration_open) values ('ميني كامب', 'ميني اليوم', app.today(), true);
insert into staff_roles (email, full_name, role, volunteer_id) select 'b2@test.com', 'اتش ار ب', 'hr', id from volunteers where code = 'B2';
select set_config('request.jwt.claims', '{"email":"b1@test.com","role":"authenticated"}', false);
set role authenticated;
do $$ begin
  perform register_camp((select id from camps where title = 'ميني اليوم'));
  raise exception 'FAIL: registered on the day';
exception when invalid_parameter_value then raise notice 'ok: no registration on the day';
end $$;
reset role;
select set_config('request.jwt.claims', '{"email":"b2@test.com","role":"authenticated"}', false);
set role authenticated;
select set_camp_attendance((select id from camps where title = 'ميني اليوم'), (select id from volunteers where code = 'B1'), true);
reset role;
select set_config('request.jwt.claims', '', false);
select t.ok((select attended_minicamp and minicamp_date = app.today() from volunteers where code = 'B1'), 'HR confirmed: on his page');

-- feedback due runs
select set_config('request.jwt.claims', '{"email":"b2@test.com","role":"authenticated"}', false);
set role authenticated;
select t.ok(exists (select 1 from feedback_due() where name = 'سارة أحمد'), 'feedback due lists the volunteer');
reset role;

-- upload: a bad student is listed, the good one is saved
insert into staff_roles (email, full_name, role) values ('u-admin@test.com', 'أدمن', 'admin');
select set_config('request.jwt.claims', '{"email":"u-admin@test.com","role":"authenticated"}', false);
set role authenticated;
create temp table up as select students.import_sheet('{
  "term": {"name": "ترم الرفع", "starts_on": "2026-09-01", "ends_on": "2027-01-31"},
  "students": [
    {"key": "s1", "name": "طالب سليم", "grade": "1 ب", "status": "انتظار"},
    {"key": "s2", "name": "طالب غلط", "grade": "سنة مش موجودة", "status": "انتظار"}
  ],
  "sessions": []}'::jsonb, true) r;
reset role;
select set_config('request.jwt.claims', '', false);
select t.ok((select r->>'applications_new' from up) = '1', 'good student saved');
select t.ok((select jsonb_array_length(r->'failed') from up) = 1 and (select r->'failed'->0->>'name' from up) = 'طالب غلط', 'bad student listed with its reason');
\echo ALL BIRTHDAY/KINDS/CAMPS TESTS PASSED
