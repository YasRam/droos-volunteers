\set ON_ERROR_STOP 1
create schema if not exists t;
create or replace function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;
grant usage on schema t to authenticated;
grant execute on all functions in schema t to authenticated;

insert into volunteers (code, full_name_ar, phone, email, main_committee, status, registered_at) values
  ('C1', 'مدرس أول', '01000000951', 'c1@test.com', 'تدريس', 'تحت المتابعة', now()),
  ('C2', 'متقدم جديد', '01000000952', 'c2@test.com', 'تدريس', 'تحت المتابعة', now()),
  ('C3', 'متقدم تاني', '01000000953', 'c3@test.com', 'تدريس', 'تحت المتابعة', now()),
  ('C4', 'اتش ار', '01000000954', 'c4@test.com', 'HR', 'مسئول', now());
insert into staff_roles (email, full_name, role, volunteer_id) select 'c4@test.com', 'اتش ار', 'admin', id from volunteers where code = 'C4';

-- interviews: same type for both sides, two the same day both count, no new types
update volunteer_hr h set interview_date = app.today(), interviewer_id = (select id from volunteers where code = 'C4')
  from volunteers v where v.id = h.volunteer_id and v.code in ('C2', 'C3');
select t.ok((select count(*) from participations p join volunteers v on v.id = p.volunteer_id where v.code = 'C4' and p.subject = 'مقابلة جديدة') = 2, 'interviewer counted twice as مقابلة جديدة');
select t.ok((select notes from participations p join volunteers v on v.id = p.volunteer_id where v.code = 'C2' and p.auto_ref like 'interview:%') = 'مع اتش ار', 'interviewee notes the interviewer');
select t.ok(not exists (select 1 from lookups where list = 'نوع الحدث' and value like 'مقابلة %' and value <> 'مقابلة جديدة'), 'no interview names in the types');

-- content preparation goes with its class
insert into lookups (list, value, form, with_content) values ('الحدث', 'تدريس', 'teaching', true), ('الحدث', 'تحضير محتوى', 'teaching', false)
on conflict on constraint lookups_unique do update set with_content = excluded.with_content;
select set_config('request.jwt.claims', '{"email":"c4@test.com","role":"authenticated"}', false);
set role authenticated;
select register_activity(jsonb_build_object('activity_date', app.today(), 'event', 'تدريس', 'subject', 'علوم', 'grade', '3 ب', 'beneficiaries', 10, 'content_on', app.today() - 1),
                         array[(select id from volunteers where code = 'C1')]);
reset role;
select t.ok((select activity_date = app.today() - 1 and subject = 'علوم' and content_of is not null from participations p join volunteers v on v.id = p.volunteer_id where v.code = 'C1' and p.event = 'تحضير محتوى'), 'preparation created with the class');
set role authenticated;
do $$ begin
  delete from participations where event = 'تحضير محتوى' and volunteer_id = (select id from volunteers where code = 'C1');
  raise exception 'FAIL: deleted the preparation alone';
exception when insufficient_privilege then raise notice 'ok: preparation is managed from its class';
end $$;
update participations set content_on = app.today() - 2 where event = 'تدريس' and volunteer_id = (select id from volunteers where code = 'C1');
reset role;
select t.ok((select activity_date from participations where event = 'تحضير محتوى' and volunteer_id = (select id from volunteers where code = 'C1')) = app.today() - 2, 'preparation day follows the class');
set role authenticated;
delete from participations where event = 'تدريس' and volunteer_id = (select id from volunteers where code = 'C1');
reset role;
select t.ok(not exists (select 1 from participations where event = 'تحضير محتوى' and volunteer_id = (select id from volunteers where code = 'C1')), 'deleted with the class');

-- an event without preparation in the settings
update lookups set with_content = false where list = 'الحدث' and value = 'تدريس';
set role authenticated;
select register_activity(jsonb_build_object('activity_date', app.today(), 'event', 'تدريس', 'subject', 'علوم', 'grade', '3 ب', 'beneficiaries', 10, 'content_on', app.today()),
                         array[(select id from volunteers where code = 'C1')]);
reset role;
select t.ok(not exists (select 1 from participations where event = 'تحضير محتوى' and volunteer_id = (select id from volunteers where code = 'C1')), 'no preparation when the event has none');
update lookups set with_content = true where list = 'الحدث' and value = 'تدريس';
select set_config('request.jwt.claims', '', false);
\echo ALL TYPES/CONTENT TESTS PASSED
