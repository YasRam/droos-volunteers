-- Terms: black list blocks enrolling, current term can change, copying students to a new term.
\set ON_ERROR_STOP 1

create schema if not exists t;
create or replace function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;

insert into staff_roles (email, full_name, role) values ('term-admin@test.com', 'أدمن', 'admin') on conflict do nothing;
insert into students.terms (name, starts_on, ends_on, is_current) values
  ('ترم قديم', '2025-09-01', '2026-01-31', false),
  ('ترم جديد', '2026-02-01', '2026-06-30', false);
insert into students.students (full_name) values ('طالب نشط'), ('طالب تالتة إعدادي'), ('طالب بلاك'), ('طالب مفصول');
insert into students.enrollments (student_id, term_id, grade, status)
select s.id, t.id, g, st from (values ('طالب نشط', '1 ب', 'نشط'), ('طالب تالتة إعدادي', '3 ع', 'تحذير'), ('طالب بلاك', '2 ب', 'نشط'), ('طالب مفصول', '4 ب', 'مفصول')) v(n, g, st)
  join students.students s on s.full_name = v.n, students.terms t where t.name = 'ترم قديم';
insert into students.applications (student_id, term_id, grade, status)
select s.id, t.id, '2 ب', 'بلاك ليست' from students.students s, students.terms t where s.full_name = 'طالب بلاك' and t.name = 'ترم قديم';

grant usage on schema t to authenticated;
grant execute on all functions in schema t to authenticated;
select set_config('request.jwt.claims', '{"email":"term-admin@test.com","role":"authenticated"}', false);
set role authenticated;

-- current term any time
select students.set_current_term((select id from students.terms where name = 'ترم قديم'));
select t.ok((select name from students.terms where is_current) = 'ترم قديم', 'set the current term');
select students.set_current_term((select id from students.terms where name = 'ترم جديد'));
select t.ok((select count(*) from students.terms where is_current) = 1 and (select name from students.terms where is_current) = 'ترم جديد', 'switch it: still one current term');

-- copy with the next year
select t.ok((select students.copy_term((select id from students.terms where name = 'ترم قديم'), (select id from students.terms where name = 'ترم جديد'), true))
  = '{"copied": 1, "already": 0, "blacklisted": 1, "finished": 1}'::jsonb, 'copy: active moved, blacklisted and last year left out, dismissed not copied');
select t.ok((select e.grade || '|' || e.status from students.enrollments e join students.students s on s.id = e.student_id join students.terms t on t.id = e.term_id
             where s.full_name = 'طالب نشط' and t.name = 'ترم جديد') = '2 ب|نشط', 'a student is 1 ب in one term and 2 ب in the next');
select t.ok((select grade from students.enrollments e join students.students s on s.id = e.student_id join students.terms t on t.id = e.term_id
             where s.full_name = 'طالب نشط' and t.name = 'ترم قديم') = '1 ب', 'the old term keeps its year');
select t.ok((students.copy_term((select id from students.terms where name = 'ترم قديم'), (select id from students.terms where name = 'ترم جديد'), false))->>'already' = '1', 'copying again skips who is there');

-- black list blocks enrolling and accepting
do $$ begin
  insert into students.enrollments (student_id, term_id, grade)
  select s.id, t.id, '3 ب' from students.students s, students.terms t where s.full_name = 'طالب بلاك' and t.name = 'ترم جديد';
  raise exception 'FAIL: blacklisted student enrolled';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  perform t.ok(sqlerrm like '%بلاك ليست%ترم قديم%', 'black list in an earlier term blocks enrolling');
end $$;
do $$ begin
  insert into students.applications (student_id, term_id, grade, status)
  select s.id, t.id, '3 ب', 'مقبول' from students.students s, students.terms t where s.full_name = 'طالب بلاك' and t.name = 'ترم جديد';
  raise exception 'FAIL: blacklisted student accepted';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  perform t.ok(true, 'black list blocks accepting too');
end $$;
-- off the black list in the earlier term: now he can come back
update students.applications set status = 'مرفوض' where student_id = (select id from students.students where full_name = 'طالب بلاك');
insert into students.applications (student_id, term_id, grade, status)
select s.id, t.id, '3 ب', 'مقبول' from students.students s, students.terms t where s.full_name = 'طالب بلاك' and t.name = 'ترم جديد';
select t.ok(exists (select 1 from students.enrollments e join students.students s on s.id = e.student_id join students.terms t on t.id = e.term_id
                     where s.full_name = 'طالب بلاك' and t.name = 'ترم جديد'), 'taken off the black list: accepted and enrolled');
reset role;

\echo ALL TERMS TESTS PASSED
