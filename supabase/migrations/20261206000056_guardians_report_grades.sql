-- Guardians report: each child with his school year, e.g. «أحمد محمد (3 ب)».
-- The year is the one in the current term, else the latest admission form.
create or replace function students.guardians_report()
returns table (guardian_id uuid, full_name text, relation text, phone text, children int, names text)
language sql stable security definer set search_path = '' as $$
  select g.id, g.full_name, g.relation, g.phone, count(s.id)::int,
         string_agg(s.full_name || coalesce(' (' || gr.grade || ')', ''), '، ' order by s.birth_date nulls last)
    from students.guardians g
    join students.students s on s.guardian_id = g.id
    left join lateral (
      select coalesce(
        (select e.grade from students.enrollments e join students.terms t on t.id = e.term_id
          where e.student_id = s.id and t.is_current limit 1),
        (select a.grade from students.applications a where a.student_id = s.id order by a.created_at desc limit 1)) as grade
    ) gr on true
   where app.has_perm('students.view_all')
   group by g.id
   order by count(s.id) desc, g.full_name
$$;
revoke all on function students.guardians_report() from public, anon;
grant execute on function students.guardians_report() to authenticated;
