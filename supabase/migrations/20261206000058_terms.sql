-- Terms, as asked on 6 Dec:
-- * a student on the black list in an earlier term can't be enrolled (or accepted) until
--   that earlier form is taken off the black list;
-- * the current term can be changed any time;
-- * «انقل الطلاب للترم الجديد»: the active students of one term are enrolled in another,
--   with the same year or the next one. Each term counts its own absences (by its dates),
--   so the old absences stay in the file but don't count in the new term.

-- The earlier term where the student's latest form was «بلاك ليست», if any.
create or replace function students.blacklisted_before(p_student uuid, p_term uuid)
returns text
language sql stable security definer set search_path = '' as $$
  select case when a.status = 'بلاك ليست' then t.name end
    from students.applications a
    join students.terms t on t.id = a.term_id
   where a.student_id = p_student
     and a.term_id <> p_term
     and t.starts_on < coalesce((select starts_on from students.terms where id = p_term), 'infinity'::date)
   order by t.starts_on desc, a.created_at desc
   limit 1
$$;
revoke all on function students.blacklisted_before(uuid, uuid) from public, anon;
grant execute on function students.blacklisted_before(uuid, uuid) to authenticated;

create or replace function students.enrollment_not_blacklisted()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  was text := students.blacklisted_before(new.student_id, new.term_id);
begin
  if was is not null then
    raise exception 'الطالب ده «بلاك ليست» في %: شيله من البلاك ليست هناك الأول', was using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists enrollments_not_blacklisted on students.enrollments;
create trigger enrollments_not_blacklisted before insert on students.enrollments
  for each row execute function students.enrollment_not_blacklisted();

-- Change the current term (one statement each, so the «one current term» index holds).
create or replace function students.set_current_term(p_term uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.has_perm('students.edit') then
    raise exception 'محتاج صلاحية تعديل الطلاب' using errcode = '42501';
  end if;
  if not exists (select 1 from students.terms where id = p_term) then
    raise exception 'الترم ده مش موجود' using errcode = 'P0002';
  end if;
  update students.terms set is_current = false where is_current and id <> p_term;
  update students.terms set is_current = true where id = p_term;
end;
$$;
revoke all on function students.set_current_term(uuid) from public, anon;
grant execute on function students.set_current_term(uuid) to authenticated;

-- Enroll the active students (نشط / تحذير) of p_from in p_to. With p_promote each moves to the
-- next year; one in the last year has nowhere to go and is left out (counted as «خلّص»).
create or replace function students.copy_term(p_from uuid, p_to uuid, p_promote boolean default false)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  g text;
  copied int := 0; already int := 0; blacklisted int := 0; finished int := 0;
begin
  if not app.has_perm('students.edit') then
    raise exception 'محتاج صلاحية تعديل الطلاب' using errcode = '42501';
  end if;
  if p_from = p_to then
    raise exception 'اختار ترمين مختلفين' using errcode = '22023';
  end if;
  for r in
    select e.student_id, e.grade from students.enrollments e
     where e.term_id = p_from and e.status in ('نشط', 'تحذير')
  loop
    if exists (select 1 from students.enrollments where student_id = r.student_id and term_id = p_to) then
      already := already + 1; continue;
    end if;
    if students.blacklisted_before(r.student_id, p_to) is not null then
      blacklisted := blacklisted + 1; continue;
    end if;
    g := r.grade;
    if p_promote then
      select x.code into g from students.grades x, students.grades cur
       where cur.code = r.grade and x.sort_order > cur.sort_order and x.is_active
       order by x.sort_order limit 1;
      if g is null then finished := finished + 1; continue; end if;
    end if;
    insert into students.enrollments (student_id, term_id, grade, status, status_by)
    values (r.student_id, p_to, g, 'نشط', app.email()::text);
    copied := copied + 1;
  end loop;
  return jsonb_build_object('copied', copied, 'already', already, 'blacklisted', blacklisted, 'finished', finished);
end;
$$;
revoke all on function students.copy_term(uuid, uuid, boolean) from public, anon;
grant execute on function students.copy_term(uuid, uuid, boolean) to authenticated;
revoke all on function students.enrollment_not_blacklisted() from public, anon, authenticated;
