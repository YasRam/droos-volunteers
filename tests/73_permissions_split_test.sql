-- Edit vs delete, the national ID with the data, interview data vs HR notes, meetings for one's own committee.
\set ON_ERROR_STOP 1
create schema if not exists t;
create or replace function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;
create or replace function t.login(email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('email', email, 'role', 'authenticated')::text, true) $$;
grant usage on schema t to authenticated;
grant execute on all functions in schema t to authenticated;

insert into public.roles (key, name, permissions) values
  ('p_editor', 'يعدّل بس', array['volunteers.view_all', 'volunteers.edit']),
  ('p_deleter', 'يعدّل ويمسح', array['volunteers.view_all', 'volunteers.edit', 'volunteers.delete']),
  ('p_own', 'اجتماعات لجنته', array['meetings.own']);
insert into staff_roles (email, full_name, role) values ('p-ed@test.com', 'م', 'p_editor'), ('p-del@test.com', 'م', 'p_deleter'), ('p-own@test.com', 'م', 'p_own');
insert into volunteers (code, full_name_ar, phone, email, main_committee, status, registered_at) values
  ('V8801', 'متطوع للمسح', '01088000001', null, 'ميديا', 'تحت المتابعة', now()),
  ('V8802', 'صاحب لجنة', '01088000002', 'p-own@test.com', 'ميديا', 'تحت المتابعة', now());
update volunteer_private set national_id = '29511010202617' where volunteer_id = (select id from volunteers where code = 'V8801');
insert into volunteer_hr (volunteer_id, acceptance, hr_notes) select id, 'مقبول', 'سر' from volunteers where code = 'V8801'
  on conflict (volunteer_id) do update set acceptance = 'مقبول', hr_notes = 'سر';

begin;
set local role authenticated;
select t.login('p-ed@test.com');
select t.ok((select national_id from volunteer_private p join volunteers v on v.id = p.volunteer_id where v.code = 'V8801') = '29511010202617', 'who sees the data sees the national ID');
select t.ok((select acceptance from volunteer_hr_read h join volunteers v on v.id = h.volunteer_id where v.code = 'V8801') = 'مقبول', 'interview result shows with the data');
select t.ok((select hr_notes from volunteer_hr_read h join volunteers v on v.id = h.volunteer_id where v.code = 'V8801') is null, 'HR notes stay hidden without hr.notes');
delete from volunteers where code = 'V8801';
select t.ok(exists (select 1 from volunteers where code = 'V8801'), 'editing is not deleting');
select t.login('p-del@test.com');
delete from volunteers where code = 'V8801';
select t.ok(not exists (select 1 from volunteers where code = 'V8801'), 'volunteers.delete deletes');
rollback;

begin;
set local role authenticated;
select t.login('p-own@test.com');
select public.save_meeting('{"meeting_date":"2026-12-01","committee":"ميديا"}'::jsonb, '{}');
select t.ok((select count(*) from meetings where committee = 'ميديا' and meeting_date = '2026-12-01') = 1, 'meetings.own: a meeting for his committee');
do $$ begin
  perform public.save_meeting('{"meeting_date":"2026-12-01","committee":"تدريس"}'::jsonb, '{}');
  raise exception 'FAIL: meeting for another committee';
exception when insufficient_privilege then perform t.ok(true, 'meetings.own: not for another committee');
end $$;
rollback;

\echo ALL PERMISSION SPLIT TESTS PASSED
