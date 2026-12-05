-- The family around a student.
--  * how many live in the house: written by hand (grandparents or grandchildren may live with them,
--    a parent may not), it's what help is planned on;
--  * a guardian sees all his children with us, even the ones registered under the other parent;
--  * a student's brothers and sisters in the activity.

alter table students.student_private
  add column if not exists household_size int check (household_size between 1 and 40);
comment on column students.student_private.household_size is 'عدد أفراد البيت (اللي عايشين مع بعض)، بيتكتب بالإيد';

-- A guardian's children: linked to him, or with his national ID as the father's or the mother's.
create or replace function students.family_student_ids()
returns uuid[]
language sql stable security definer set search_path = '' as $$
  with acc as (
    select a.kind, a.student_id, a.guardian_id, g.national_id
      from students.accounts a
      left join students.guardians g on g.id = a.guardian_id
     where a.user_id = auth.uid()
  )
  select coalesce(array_agg(distinct s.id), '{}')
    from acc
    join students.students s on (acc.kind = 'student' and s.id = acc.student_id)
                             or (acc.kind = 'guardian' and s.guardian_id = acc.guardian_id)
                             or (acc.kind = 'guardian' and acc.national_id is not null and (
                                   exists (select 1 from students.guardians g2 where g2.id = s.guardian_id and g2.national_id = acc.national_id)
                                or exists (select 1 from students.student_private p where p.student_id = s.id
                                             and acc.national_id in (p.father_national_id, p.mother_national_id))))
$$;

-- Brothers and sisters: the same guardian, or a parent's national ID in common
-- (the guardian's, the father's or the mother's on either file).
create or replace function students.parent_ids(p_student uuid)
returns text[]
language sql stable security definer set search_path = '' as $$
  select array_remove(array[g.national_id, p.father_national_id, p.mother_national_id], null)
    from students.students s
    left join students.guardians g on g.id = s.guardian_id
    left join students.student_private p on p.student_id = s.id
   where s.id = p_student
$$;
revoke all on function students.parent_ids(uuid) from public, anon, authenticated;

create or replace function students.siblings(p_student uuid)
returns table (id uuid, full_name text, gender text, birth_date date, grade text)
language sql stable security definer set search_path = '' as $$
  with me as (
    select s.id, s.guardian_id, students.parent_ids(s.id) parents
      from students.students s
     where s.id = p_student
       and (app.has_perm('students.view_all') or s.id = any (students.family_student_ids()))
  )
  select o.id, o.full_name, o.gender, o.birth_date,
         (select e.grade from students.enrollments e where e.student_id = o.id order by e.status_at desc limit 1)
    from me
    join students.students o on o.id <> me.id
   where (me.guardian_id is not null and o.guardian_id = me.guardian_id)
      or students.parent_ids(o.id) && me.parents
   order by o.birth_date nulls last
$$;
revoke all on function students.siblings(uuid) from public, anon;
grant execute on function students.siblings(uuid) to authenticated;

-- Guardians and how many children each has with us.
create or replace function students.guardians_report()
returns table (guardian_id uuid, full_name text, relation text, phone text, children int, names text)
language sql stable security definer set search_path = '' as $$
  select g.id, g.full_name, g.relation, g.phone, count(s.id)::int,
         string_agg(s.full_name, '، ' order by s.birth_date nulls last)
    from students.guardians g
    join students.students s on s.guardian_id = g.id
   where app.has_perm('students.view_all')
   group by g.id
   order by count(s.id) desc, g.full_name
$$;
revoke all on function students.guardians_report() from public, anon;
grant execute on function students.guardians_report() to authenticated;
