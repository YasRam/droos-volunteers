-- Restore in parts: begin empties, parts add rows in table order, finish sets sequences and the log.
\set ON_ERROR_STOP 1
create schema if not exists t;
create or replace function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;
create or replace function t.login(email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('email', email, 'role', 'authenticated')::text, true) $$;
grant usage on schema t to authenticated;
grant execute on all functions in schema t to authenticated;

insert into staff_roles (email, full_name, role) values ('r-admin@test.com', 'أدمن', 'admin');
insert into volunteers (code, full_name_ar, phone, email, status, registered_at) values
  ('V8801', 'قديم', '01088000001', 'old@test.com', 'تحت المتابعة', now());

create temp table snap as
  select jsonb_build_object(
    'volunteers', (select jsonb_agg(to_jsonb(v)) from volunteers v),
    'staff_roles', (select jsonb_agg(to_jsonb(s)) from staff_roles s),
    'audit_log', (select coalesce(jsonb_agg(to_jsonb(a)), '[]') from audit_log a)) as j;
grant select on snap to authenticated;

begin;
set local role authenticated;
select t.login('old@test.com');
do $$ begin
  perform public.restore_begin(array['volunteers']);
  raise exception 'FAIL: a volunteer restored';
exception when insufficient_privilege then perform t.ok(true, 'only backup.manage');
end $$;
select t.login('r-admin@test.com');
select public.restore_begin(array['volunteers', 'staff_roles', 'audit_log']);
select t.ok((select count(*) from volunteers) = 0, 'begin empties the tables');
select t.ok(public.restore_part('staff_roles', (select j -> 'staff_roles' from snap)) > 0, 'roles back first, so the admin stays admin');
select t.ok(public.restore_part('volunteers', (select j -> 'volunteers' from snap)) = (select jsonb_array_length(j -> 'volunteers') from snap), 'every volunteer back');
select public.restore_part('audit_log', (select j -> 'audit_log' from snap));
select public.restore_finish(array['volunteers', 'staff_roles', 'audit_log'], '2026-12-07T00:29:43Z', '{"volunteers": 1}');
select t.ok(exists (select 1 from volunteers where code = 'V8801'), 'the old volunteer is there');
select t.ok(exists (select 1 from audit_log where table_name = 'backup' and new_row ->> 'exported_at' = '2026-12-07T00:29:43Z'), 'the restore is logged');
do $$ begin
  perform public.restore_part('pg_authid', '[]');
  raise exception 'FAIL: restored into an unknown table';
exception when invalid_parameter_value then perform t.ok(true, 'only backup tables');
end $$;
rollback;
