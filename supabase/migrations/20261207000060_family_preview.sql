-- «شوف صفحة الأسرة»: staff can open a student's family page exactly as the guardian sees it.
-- The page's data is built in one place (family_home_data) for both the family and the preview.

create or replace function students.family_home_data(p_kind text, p_login text, p_name text, p_guardian uuid, p_ids uuid[])
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d date := app.today();
begin
  return jsonb_build_object(
    'kind', p_kind,
    'login', p_login,
    'name', p_name,
    'guardian_id', p_guardian,
    'rules_done', students.rules_done(p_guardian),
    'org', (select to_jsonb(o) - 'id' - 'updated_by' from students.org_info o limit 1),
    'children', (
      select coalesce(jsonb_agg(c order by c->>'full_name'), '[]') from (
        select jsonb_build_object(
          'id', s.id,
          'full_name', s.full_name,
          'school', s.school,
          'carnet_no', s.carnet_no,
          'grade', coalesce(e.grade, ap.grade),
          'status', e.status,
          'application', ap.status,
          'counts', (select jsonb_build_object(
                        'present', count(*) filter (where m.is_present),
                        'absent', count(*) filter (where m.counts_absence),
                        'excused', count(*) filter (where a.mark = 'معتذر'),
                        'violations', count(*) filter (where m.is_violation))
                       from students.attendance a
                       join students.attendance_marks m on m.code = a.mark
                       join students.class_sessions cs on cs.id = a.session_id
                      where a.student_id = s.id and (tm.id is null or cs.on_date between tm.starts_on and tm.ends_on)),
          'recent', (select coalesce(jsonb_agg(x order by x->>'date' desc), '[]') from (
                       select jsonb_build_object('date', cs.on_date, 'subject', cs.subject, 'mark', a.mark, 'note', a.note) x
                         from students.attendance a join students.class_sessions cs on cs.id = a.session_id
                        where a.student_id = s.id
                        order by cs.on_date desc, cs.starts_at desc limit 12) q),
          'exams', (select coalesce(jsonb_agg(x order by x->>'date' desc), '[]') from (
                       select jsonb_build_object('date', cs.on_date, 'subject', cs.subject, 'score', r.score, 'max', cs.max_score) x
                         from students.exam_results r join students.class_sessions cs on cs.id = r.session_id
                        where r.student_id = s.id
                        order by cs.on_date desc limit 6) q),
          'upcoming', (select coalesce(jsonb_agg(x order by x->>'date', x->>'starts_at'), '[]') from (
                       select jsonb_build_object('date', cs.on_date, 'starts_at', cs.starts_at, 'ends_at', cs.ends_at,
                                                 'subject', cs.subject, 'kind', cs.kind, 'status', cs.status) x
                         from students.class_sessions cs
                        where cs.on_date between d and d + 7
                          and cs.status in ('متوقعة', 'اتلغت')
                          and s.id in (select students.class_student_ids(cs.slot_id, cs.id))
                        order by cs.on_date, cs.starts_at limit 20) q)
        ) c
        from students.students s
        left join students.terms tm on tm.is_current
        left join students.enrollments e on e.student_id = s.id and e.term_id = tm.id
        left join students.applications ap on ap.student_id = s.id and ap.term_id = tm.id
       where s.id = any (p_ids)
      ) z)
  );
end;
$$;
revoke all on function students.family_home_data(text, text, text, uuid, uuid[]) from public, anon, authenticated;

create or replace function students.family_home()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  acc students.accounts := app.family_account();
begin
  if acc.user_id is null then
    raise exception 'الحساب ده مش حساب ولي أمر أو طالب' using errcode = '42501';
  end if;
  return students.family_home_data(
    acc.kind,
    split_part(acc.login_email::text, '@', 1),
    case when acc.kind = 'guardian' then (select g.full_name from students.guardians g where g.id = acc.guardian_id)
         else (select s.full_name from students.students s where s.id = acc.student_id) end,
    coalesce(acc.guardian_id, (select s.guardian_id from students.students s where s.id = acc.student_id)),
    students.family_student_ids());
end;
$$;

-- The page of the student's guardian: the student and his brothers and sisters in the activity.
create or replace function students.family_preview(p_student uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  st students.students;
begin
  if not app.has_perm('students.view_all') then
    raise exception 'محتاج صلاحية «يشوف كل الطلاب»' using errcode = '42501';
  end if;
  select * into st from students.students where id = p_student;
  if st.id is null then
    raise exception 'الطالب ده مش موجود' using errcode = 'P0002';
  end if;
  return students.family_home_data(
    'guardian',
    coalesce((select g.phone from students.guardians g where g.id = st.guardian_id), ''),
    coalesce((select g.full_name from students.guardians g where g.id = st.guardian_id), 'ولي أمر ' || st.full_name),
    st.guardian_id,
    array[st.id] || coalesce((select array_agg(x.id) from students.siblings(st.id) x), '{}'));
end;
$$;
revoke all on function students.family_preview(uuid) from public, anon;
grant execute on function students.family_preview(uuid) to authenticated;
