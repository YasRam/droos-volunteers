-- A certificate is approved, then emailed to the management; «اللي اتبعت» lists it.
\set ON_ERROR_STOP 1
create schema if not exists t;
create or replace function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;
create or replace function t.login(email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('email', email, 'role', 'authenticated')::text, true) $$;
grant usage on schema t to authenticated;
grant execute on all functions in schema t to authenticated;

insert into public.roles (key, name, permissions) values ('c_rev', 'شهادات', array['certificates.review']);
insert into staff_roles (email, full_name, role) values ('c-rev@test.com', 'م', 'c_rev');
insert into volunteers (code, full_name_ar, phone, email, status, registered_at) values
  ('V8901', 'طالب شهادة', '01089000001', 'c-vol@test.com', 'تحت المتابعة', now());
insert into certificate_requests (id, volunteer_id, id_card_path, purpose)
  select '00000000-0000-0000-0000-0000000c0001', id, 'x/front.jpg', 'كلية الهندسة' from volunteers where code = 'V8901';
update mail_settings set management_email = 'boss@test.com';

begin;
set local role authenticated;
select t.login('c-vol@test.com');
do $$ begin
  perform public.certificate_mail_info('00000000-0000-0000-0000-0000000c0001');
  raise exception 'FAIL: a volunteer read where it goes';
exception when insufficient_privilege then perform t.ok(true, 'only certificates.review');
end $$;
select t.login('c-rev@test.com');
do $$ begin
  perform public.certificate_mail_info('00000000-0000-0000-0000-0000000c0001');
  raise exception 'FAIL: mailed before the approval';
exception when others then perform t.ok(sqlerrm like '%وافق%', 'approve first');
end $$;
update certificate_requests set status = 'accepted' where id = '00000000-0000-0000-0000-0000000c0001';
select t.ok(public.certificate_mail_info('00000000-0000-0000-0000-0000000c0001') ->> 'to' = 'boss@test.com', 'goes to the management');
select t.ok(public.certificate_mail_info('00000000-0000-0000-0000-0000000c0001') ->> 'subject' <> '', 'with the subject from the settings');
select public.certificate_mailed('00000000-0000-0000-0000-0000000c0001', 'شهادات التطوع', true, null, 'نص', true);
select t.ok((select mailed_at is not null and mailed_subject = 'شهادات التطوع' from certificate_requests where id = '00000000-0000-0000-0000-0000000c0001'), 'the request remembers it was mailed');
rollback;

select t.ok((select count(*) from notifications where title = 'اتوافق على شهادة التطوع') = 0, 'nothing left over');
select t.ok(exists (select 1 from pg_proc where proname = 'certificate_mailed'), 'certificate_mailed exists');
