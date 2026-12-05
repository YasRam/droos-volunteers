\set ON_ERROR_STOP 1
create schema if not exists t;
create or replace function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;
grant usage on schema t to authenticated;
grant execute on all functions in schema t to authenticated;

insert into staff_roles (email, full_name, role) values ('h-admin@test.com', 'أدمن', 'admin');
insert into volunteers (code, full_name_ar, phone, email, main_committee, status, registered_at) values
  ('H1', 'قديم تحت المتابعة', '01000000951', 'h1@test.com', 'تدريس', 'تحت المتابعة', now());
insert into camps (kind, title, camp_date, end_date) values ('كامب', 'كامب فايد', '2024-01-26', '2024-01-29');

select set_config('request.jwt.claims', '{"email":"h-admin@test.com","role":"authenticated"}', false);
set role authenticated;

-- the live way still keeps the rules
do $$ begin
  perform set_camp_attendance((select id from camps where title = 'كامب فايد'), (select id from volunteers where code = 'H1'), true);
  raise exception 'FAIL: camp before the mini camp';
exception when check_violation then raise notice 'ok: live confirmation keeps the journey rules';
end $$;

-- the upload of an old camp records it as it happened
select t.ok(import_camp_attendance((select id from camps where title = 'كامب فايد'), array[(select id from volunteers where code = 'H1')]) = 1, 'old camp uploaded');
select t.ok((select attended_camp and camp_date = '2024-01-26' from volunteers where code = 'H1'), 'volunteer marked as attended');
select t.ok(coalesce(current_setting('app.history_import', true), '') <> 'on', 'the rules are back after the upload');

-- the rules still hold after it
do $$ begin
  update volunteers set status = 'مسئول' where code = 'H1';
  raise exception 'FAIL: responsible without the graduation';
exception when check_violation then raise notice 'ok: rules apply again';
end $$;

reset role;
select set_config('request.jwt.claims', '{"email":"h1@test.com","role":"authenticated"}', false);
set role authenticated;
do $$ begin
  perform import_camp_attendance((select id from camps where title = 'كامب فايد'), '{}');
  raise exception 'FAIL: volunteer uploaded';
exception when insufficient_privilege then raise notice 'ok: only who can upload data';
end $$;
reset role;

-- an out volunteer: an old activity or his interview record don't bring him back
insert into volunteers (code, full_name_ar, phone, email, main_committee, status, registered_at) values
  ('H2', 'خارج قديم', '01000000952', 'h2@test.com', 'تدريس', 'خارج المتابعة', now());
select set_config('request.jwt.claims', '{"email":"h-admin@test.com","role":"authenticated"}', false);
set role authenticated;
update volunteer_hr set acceptance = 'معتذر نهائى', interview_date = '2023-08-01', interviewer = 'حد' where volunteer_id = (select id from volunteers where code = 'H2');
select t.ok((select status from volunteers where code = 'H2') = 'خارج المتابعة', 'interview record keeps him out');
insert into participations (volunteer_id, activity_date, event, status) select id, '2024-03-01', 'تنظيم', 'accepted' from volunteers where code = 'H2';
select t.ok((select status from volunteers where code = 'H2') = 'خارج المتابعة', 'old activity keeps him out');
insert into participations (volunteer_id, activity_date, event, status) select id, app.today(), 'تنظيم', 'accepted' from volunteers where code = 'H2';
select t.ok((select status from volunteers where code = 'H2') = 'تحت المتابعة', 'a recent activity brings him back');
reset role;
