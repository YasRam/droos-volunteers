-- =====================================================================
-- 43) Birthdays, class kinds for the volunteers' attendance, camps confirmed by HR.
--
--  1) «محتاجين فيد باك» is one quick query (it took ~5s per call).
--  2) A nice message to everyone on his birthday (volunteers, students and their families);
--     the volunteer's committee leaders are reminded too.
--  3) The weekly class decides what the volunteers' attendance is: تدريس / تأسيس / كورس / امتحان,
--     and now ورشة / ندوة (families may attend those: their count is kept on the class).
--     A one-time class picks its own kind. The daily follow-up keeps all of them for a class
--     that was not recorded.
--  4) Mini camp / camp / graduation: nobody registers on the day or after; HR (or camps.manage)
--     confirms who attended, which sets it on his page. Never in the daily follow-up.
--  5) The «سبب الخروج» list is not used anymore: the reason is free text.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) feedback due, set based
-- ---------------------------------------------------------------------
create or replace function app.feedback_due()
returns table (kind text, id uuid, name text, last_on date)
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := app.my_volunteer_id();
  all_vols boolean := app.has_perm('volunteers.edit') or app.has_perm('hr.edit') or app.has_perm('hr.notes');
  mine text[] := app.my_committees();
  all_stu boolean := app.has_perm('students.view_all');
  taught uuid[];
begin
  if app.is_family() then
    return;
  end if;
  return query
  with last as (select f.volunteer_id, max(f.given_on) d from public.volunteer_feedback f group by f.volunteer_id)
  select 'volunteer'::text, v.id, v.full_name_ar, l.d
    from public.volunteers v
    left join last l on l.volunteer_id = v.id
   where v.status::text <> 'خارج المتابعة'
     and v.id is distinct from me
     and (all_vols or v.main_committee = any (mine) or v.sub_committee = any (mine))
     and (l.d is null or l.d <= app.today() - 90);

  if not all_stu then
    taught := students.taught_student_ids();
  end if;
  return query
  with last as (select f.student_id, max(f.given_on) d from students.feedback f group by f.student_id)
  select 'student'::text, s.id, s.full_name, l.d
    from students.students s
    join students.enrollments e on e.student_id = s.id and e.term_id = students.current_term() and e.status in ('نشط', 'تحذير')
    left join last l on l.student_id = s.id
   where (all_stu or s.id = any (taught))
     and (l.d is null or l.d <= app.today() - 90);
end;
$$;
revoke all on function app.feedback_due() from public, anon;
grant execute on function app.feedback_due() to authenticated;

-- ---------------------------------------------------------------------
-- 2) birthdays
-- ---------------------------------------------------------------------
-- Born on 29 Feb → celebrated on 28 Feb in other years.
create or replace function app.is_birthday(p_birth date, p_day date)
returns boolean language sql immutable as $$
  select p_birth is not null and (
    (extract(month from p_birth), extract(day from p_birth)) = (extract(month from p_day), extract(day from p_day))
    or (extract(month from p_birth) = 2 and extract(day from p_birth) = 29
        and extract(month from p_day) = 2 and extract(day from p_day) = 28
        and not (extract(year from p_day)::int % 4 = 0 and (extract(year from p_day)::int % 100 <> 0 or extract(year from p_day)::int % 400 = 0))))
$$;

create or replace function app.birthday_greetings()
returns int
language plpgsql security definer set search_path = '' as $$
declare
  d date := app.today();
  n int := 0;
  r record;
begin
  -- volunteers in follow-up
  for r in select v.id, v.email, split_part(btrim(v.full_name_ar), ' ', 1) first_name, v.full_name_ar, v.main_committee, v.sub_committee
             from public.volunteers v
            where v.status::text <> 'خارج المتابعة' and app.is_birthday(v.birth_date, d)
  loop
    if r.email is not null then
      perform app.notify(array[r.email]::extensions.citext[],
        'كل سنة وإنت طيب يا ' || r.first_name || ' 🎂',
        'عيد ميلاد سعيد! شكراً على كل حصة وكل ساعة بتديها للطلاب. ربنا يسعدك ويحقق لك كل اللي بتتمناه، وسنة جاية مليانة خير ونجاح 💙',
        '/me');
    end if;
    perform app.notify(
      (select coalesce(array_agg(distinct c.email), '{}') from public.committee_leaders c
        where c.committee in (r.main_committee, r.sub_committee) and c.email is distinct from r.email),
      'النهارده عيد ميلاد ' || r.full_name_ar || ' 🎂',
      'متنساش تقوله كل سنة وإنت طيب',
      '/volunteers/' || r.id);
    n := n + 1;
  end loop;

  -- students this term: the student's own account and the guardian's
  for r in select s.id, s.full_name, split_part(btrim(s.full_name), ' ', 1) first_name, s.guardian_id
             from students.students s
             join students.enrollments e on e.student_id = s.id and e.term_id = students.current_term()
                                        and e.status not in ('مفصول', 'منقطع', 'اتنقل')
            where app.is_birthday(s.birth_date, d)
  loop
    perform app.notify(
      (select coalesce(array_agg(a.login_email), '{}') from students.accounts a
        where (a.kind = 'student' and a.student_id = r.id) or (a.kind = 'guardian' and a.guardian_id = r.guardian_id)),
      'كل سنة و' || r.first_name || ' طيب 🎂',
      'كل فريق نشاط دروس التقوية بيقول لـ ' || r.first_name
        || ' عيد ميلاد سعيد! ربنا يحفظه ويسعده وتكون سنة مليانة نجاح وتفوق 🌟',
      '/family');
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function app.birthday_greetings() from public, anon, authenticated;

do $$ begin
  perform cron.schedule('birthday-greetings', '0 6 * * *', $c$select app.birthday_greetings()$c$);
exception when others then null;
end $$;

-- ---------------------------------------------------------------------
-- 3) class kinds → the volunteers' attendance
-- ---------------------------------------------------------------------
-- The kinds of a weekly class: «حصة» is called «تدريس» now, «ورشة ثابتة» is «ورشة».
insert into public.lookups (list, value, sort_order)
select 'نوع الحصة', v, n from (values ('تدريس', 1), ('تأسيس', 2), ('كورس', 3), ('امتحان', 4), ('ورشة', 5), ('ندوة', 6)) t(v, n)
on conflict do nothing;
update public.lookups set sort_order = t.n, is_active = true
  from (values ('تدريس', 1), ('تأسيس', 2), ('كورس', 3), ('امتحان', 4), ('ورشة', 5), ('ندوة', 6)) t(v, n)
 where list = 'نوع الحصة' and value = t.v;
alter table public.schedule_slots alter column kind set default 'تدريس';
update public.schedule_slots set kind = 'تدريس' where kind = 'حصة' or kind is null;
update public.schedule_slots set kind = 'ورشة' where kind = 'ورشة ثابتة';
delete from public.lookups where list = 'نوع الحصة' and value in ('حصة', 'ورشة ثابتة');

-- events of the daily follow-up for them
insert into public.lookups (list, value, sort_order, form, report_column)
values ('الحدث', 'ندوة', 120, 'optional', 'events')
on conflict do nothing;
update public.lookups set is_active = true where list = 'الحدث' and value in ('تدريس', 'تأسيس', 'كورس', 'امتحان شهري', 'ورشة فنية', 'ندوة');

-- a one-time class picks its kind; families who came to a workshop / seminar are counted
alter table students.class_sessions
  add column if not exists activity          text,
  add column if not exists guardians_present int check (guardians_present is null or guardians_present >= 0);
comment on column students.class_sessions.activity is 'نوع الحصة (تدريس، تأسيس، كورس، امتحان، ورشة، ندوة). فاضي = زي الحصة الأسبوعية.';
comment on column students.class_sessions.guardians_present is 'عدد أولياء الأمور اللي حضروا (ورشة أو ندوة).';

create or replace function app.class_event(p_kind text)
returns text language sql immutable as $$
  select case
    when p_kind ilike '%امتحان%' then 'امتحان شهري'
    when p_kind ilike '%تأسيس%' then 'تأسيس'
    when p_kind ilike '%كورس%' then 'كورس'
    when p_kind ilike '%ورشة%' then 'ورشة فنية'
    when p_kind ilike '%ندوة%' then 'ندوة'
    else 'تدريس' end
$$;

-- One participation per class for its teachers, as soon as it is recorded.
create or replace function students.sync_participation(p_session uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  cs students.class_sessions;
  s public.schedule_slots;
  ref text := 'session:' || p_session;
  ev text;
  present int;
  who uuid[];
begin
  select * into cs from students.class_sessions where id = p_session;
  perform app.begin_internal();
  delete from public.participations where auto_ref = ref;
  if cs.id is not null and cs.attendance_at is not null and cs.status <> 'اتلغت' then
    select * into s from public.schedule_slots where id = cs.slot_id;
    select count(*) filter (where m.is_present) into present
      from students.attendance a join students.attendance_marks m on m.code = a.mark where a.session_id = cs.id;
    update students.class_sessions set present_count = present where id = cs.id and present_count is distinct from present;
    ev := app.class_event(case when cs.kind = 'امتحان' then 'امتحان' else coalesce(cs.activity, s.kind) end);
    who := case when cs.substitute_id is not null then array[cs.substitute_id] else cs.teacher_ids end;
    insert into public.participations (volunteer_id, activity_date, event, subject, grade, place, beneficiaries, status, method,
                                       auto_ref, created_by, reviewed_by, reviewed_at)
    select v, cs.on_date, ev, cs.subject, s.grade, coalesce(s.place, 'الفرع'),
           nullif(coalesce(present, 0) + coalesce(cs.guardians_present, 0), 0), 'accepted', 'group',
           ref, cs.attendance_by, cs.attendance_by, now()
      from unnest(who) v
    on conflict do nothing;
  end if;
  perform app.end_internal();
end;
$$;

-- Recording only the families' count (a seminar without a student list) also records the class.
create or replace function students.session_recorded()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.guardians_present is distinct from old.guardians_present or new.activity is distinct from old.activity then
    if new.guardians_present is not null and new.attendance_at is null then
      update students.class_sessions
         set attendance_at = now(), attendance_by = app.email()::text,
             status = case when status = 'متوقعة' then 'اتعملت' else status end
       where id = new.id;
    end if;
    perform students.sync_participation(new.id);
  end if;
  return null;
end;
$$;
drop trigger if exists class_sessions_recorded on students.class_sessions;
create trigger class_sessions_recorded after update of guardians_present, activity on students.class_sessions
  for each row execute function students.session_recorded();

-- ---------------------------------------------------------------------
-- 4) camps
-- ---------------------------------------------------------------------
update public.lookups set is_active = false
 where list = 'الحدث' and value in ('ميني كامب', 'كامب', 'حفلة تخرج', 'حفلة التخرج');

create or replace function app.no_camp_in_followup()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not app.is_internal() and new.event in ('ميني كامب', 'كامب', 'حفلة تخرج', 'حفلة التخرج') then
    raise exception '«%» مش بيتسجل في المتابعة اليومية: الاتش ار بيأكد الحضور من صفحة الكامبات', new.event
      using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists participations_no_camp on public.participations;
create trigger participations_no_camp before insert or update of event on public.participations
  for each row execute function app.no_camp_in_followup();

-- Registering (oneself or by the organizers) closes on the day itself.
create or replace function app.camp_closed_on_the_day()
returns trigger language plpgsql set search_path = '' as $$
declare
  d date;
begin
  if app.is_internal() or new.status = 'cancelled' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status <> 'cancelled' then
    return new;
  end if;
  select camp_date into d from public.camps where id = new.camp_id;
  if d <= app.today() then
    raise exception 'التسجيل بيقفل يوم الميعاد. الاتش ار بيأكد اللي حضر' using errcode = '22023';
  end if;
  return new;
end;
$$;
drop trigger if exists camp_registrations_on_the_day on public.camp_registrations;
create trigger camp_registrations_on_the_day before insert or update of status on public.camp_registrations
  for each row execute function app.camp_closed_on_the_day();

-- HR confirms who attended (sets it on the volunteer's page). Same as before, plus hr.edit,
-- and the confirmation itself is allowed on the day.
create or replace function public.set_camp_attendance(p_camp uuid, p_volunteer uuid, p_attended boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.camps;
  still boolean;
begin
  if not (app.has_perm('camps.manage') or app.has_perm('hr.edit')) then
    raise exception 'تأكيد الحضور للاتش ار' using errcode = '42501';
  end if;
  select * into c from public.camps where id = p_camp;
  if c.id is null then
    raise exception 'الكامب ده مش موجود';
  end if;
  if p_attended and c.camp_date > app.today() then
    raise exception 'الحضور بيتأكد يوم الميعاد أو بعده' using errcode = '22023';
  end if;
  perform app.begin_internal();
  insert into public.camp_registrations (camp_id, volunteer_id, status, attended)
  values (p_camp, p_volunteer, 'confirmed', p_attended)
  on conflict (camp_id, volunteer_id) do update set attended = p_attended,
    status = case when p_attended then 'confirmed' else public.camp_registrations.status end;
  select exists (select 1 from public.camp_registrations r join public.camps k on k.id = r.camp_id
                  where r.volunteer_id = p_volunteer and r.attended and k.kind = c.kind) into still;
  if c.kind = 'ميني كامب' then
    update public.volunteers set
      attended_minicamp = case when p_attended or still then true when minicamp_date = c.camp_date then false else attended_minicamp end,
      minicamp_date     = case when p_attended then c.camp_date when not still and minicamp_date = c.camp_date then null else minicamp_date end
     where id = p_volunteer;
  elsif c.kind = 'كامب' then
    update public.volunteers set
      attended_camp = case when p_attended or still then true when camp_date = c.camp_date then false else attended_camp end,
      camp_date     = case when p_attended then c.camp_date when not still and camp_date = c.camp_date then null else camp_date end
     where id = p_volunteer;
  else
    update public.volunteers set
      attended_graduation = case when p_attended or still then true when graduation_date = c.camp_date then false else attended_graduation end,
      graduation_date     = case when p_attended then c.camp_date when not still and graduation_date = c.camp_date then null else graduation_date end
     where id = p_volunteer;
  end if;
  perform app.end_internal();
end;
$$;
grant execute on function public.set_camp_attendance(uuid, uuid, boolean) to authenticated;

-- HR reads the registrations and the camps (to confirm)
drop policy if exists camp_reg_read_hr on public.camp_registrations;
create policy camp_reg_read_hr on public.camp_registrations for select to authenticated
  using ((select app.has_perm('hr.edit')));

-- ---------------------------------------------------------------------
-- 5) exit reason is free text
-- ---------------------------------------------------------------------
delete from public.lookups where list in ('سبب الخروج', 'القائم على المقابلة');

-- ---------------------------------------------------------------------
-- 6) uploads: what fails is listed, the rest is saved
-- ---------------------------------------------------------------------
-- Uploading the students' sheet: a student or a class that fails is reported, the rest is saved.
create or replace function students.import_sheet(p jsonb, p_apply boolean default false)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t jsonb := p->'term';
  term uuid;
  s jsonb; x jsonb; m jsonb;
  ids jsonb := '{}';            -- student key -> uuid
  sid uuid; gid uuid; csid uuid; slot public.schedule_slots;
  pr jsonb; nid text; d date; dayname text; n int;
  st jsonb := jsonb_build_object('students_new',0,'students_updated',0,'guardians_new',0,'phones_new',0,
    'applications_new',0,'accepted_now',0,'sessions_new',0,'sessions_linked',0,'marks_new',0,'marks_changed',0,
    'marks_kept',0,'warnings',0);
  bump text;
  fails jsonb := '[]';
  inc constant text := 'استيراد شيت الطلاب';
begin
  if not (app.has_perm('students.edit') and app.has_perm('students.view_sensitive')) then
    raise exception 'رفع الشيت محتاج صلاحية «يضيف ويعدّل طلاب» و«البيانات الحساسة»';
  end if;
  if coalesce(t->>'name', '') = '' then
    raise exception 'اختار الترم';
  end if;

  begin  -- everything below is undone when this is only a preview
    perform set_config('students.importing', 'on', true);

    -- the term
    select id into term from students.terms where name = t->>'name';
    if term is null then
      insert into students.terms (name, starts_on, ends_on, is_current)
      values (t->>'name', (t->>'starts_on')::date, (t->>'ends_on')::date,
              not exists (select 1 from students.terms where is_current))
      returning id into term;
    end if;

    -- students
    for s in select * from jsonb_array_elements(coalesce(p->'students', '[]'))
    loop
     begin
      nid := nullif(s->>'national_id', '');
      sid := null;
      if nid is not null then
        select student_id into sid from students.student_private where national_id = nid;
      end if;
      if sid is null then
        select id into sid from students.students
         where students.norm_name(full_name) = students.norm_name(s->>'name')
         order by created_at limit 1;
      end if;

      -- the guardian (father), shared by brothers and sisters
      gid := null;
      x := s->'guardian';
      if x is not null and coalesce(x->>'name', '') <> '' then
        if coalesce(x->>'national_id', '') <> '' then
          select id into gid from students.guardians where national_id = x->>'national_id';
        end if;
        if gid is null and coalesce(x->>'phone', '') <> '' then
          select id into gid from students.guardians
           where phone = x->>'phone' and students.norm_name(full_name) = students.norm_name(x->>'name') limit 1;
        end if;
        if gid is null then
          insert into students.guardians (full_name, relation, national_id, id_valid_until, job, phone)
          values (x->>'name', 'أب', nullif(x->>'national_id', ''), nullif(x->>'valid_until', '')::date,
                  nullif(x->>'job', ''), nullif(x->>'phone', ''))
          returning id into gid;
          st := jsonb_set(st, '{guardians_new}', to_jsonb((st->>'guardians_new')::int + 1));
        end if;
      end if;

      if sid is null then
        insert into students.students (full_name, gender, school, school_shift, guardian_id, notes, created_by)
        values (s->>'name', nullif(s->>'gender', ''), nullif(s->>'school', ''), nullif(s->>'shift', ''), gid,
                nullif(s->>'notes', ''), inc)
        returning id into sid;
        bump := 'students_new';
      else
        update students.students set
          gender = coalesce(gender, nullif(s->>'gender', '')),
          school = coalesce(nullif(s->>'school', ''), school),
          school_shift = coalesce(nullif(s->>'shift', ''), school_shift),
          guardian_id = coalesce(guardian_id, gid)
         where id = sid;
        bump := 'students_updated';
      end if;
      st := jsonb_set(st, array[bump], to_jsonb((st->>bump)::int + 1));
      ids := ids || jsonb_build_object(s->>'key', sid);

      -- private details: fill what is empty, never wipe
      pr := coalesce(s->'private', '{}') || jsonb_strip_nulls(jsonb_build_object('national_id', nid));
      if pr <> '{}' then
        insert into students.student_private as sp (student_id, national_id, address, father_name, father_national_id,
          father_id_valid_until, father_job, mother_name, mother_national_id, mother_id_valid_until, mother_job,
          kids_under_5, kids_5_to_10, boys_over_10, girls_over_10, important_notes, updated_by)
        values (sid, nullif(pr->>'national_id', ''), nullif(pr->>'address', ''), nullif(pr->>'father_name', ''),
          nullif(pr->>'father_national_id', ''), nullif(pr->>'father_id_valid_until', '')::date, nullif(pr->>'father_job', ''),
          nullif(pr->>'mother_name', ''), nullif(pr->>'mother_national_id', ''), nullif(pr->>'mother_id_valid_until', '')::date,
          nullif(pr->>'mother_job', ''), (pr->>'kids_under_5')::int, (pr->>'kids_5_to_10')::int, (pr->>'boys_over_10')::int,
          (pr->>'girls_over_10')::int, nullif(pr->>'important_notes', ''), inc)
        on conflict (student_id) do update set
          national_id = coalesce(sp.national_id, excluded.national_id),
          address = coalesce(sp.address, excluded.address),
          father_name = coalesce(sp.father_name, excluded.father_name),
          father_national_id = coalesce(sp.father_national_id, excluded.father_national_id),
          father_id_valid_until = coalesce(sp.father_id_valid_until, excluded.father_id_valid_until),
          father_job = coalesce(sp.father_job, excluded.father_job),
          mother_name = coalesce(sp.mother_name, excluded.mother_name),
          mother_national_id = coalesce(sp.mother_national_id, excluded.mother_national_id),
          mother_id_valid_until = coalesce(sp.mother_id_valid_until, excluded.mother_id_valid_until),
          mother_job = coalesce(sp.mother_job, excluded.mother_job),
          kids_under_5 = coalesce(sp.kids_under_5, excluded.kids_under_5),
          kids_5_to_10 = coalesce(sp.kids_5_to_10, excluded.kids_5_to_10),
          boys_over_10 = coalesce(sp.boys_over_10, excluded.boys_over_10),
          girls_over_10 = coalesce(sp.girls_over_10, excluded.girls_over_10),
          important_notes = coalesce(sp.important_notes, excluded.important_notes);
      end if;

      -- phones
      n := coalesce((select max(sort_order) from students.phones where student_id = sid), 0);
      for x in select * from jsonb_array_elements(coalesce(s->'phones', '[]'))
      loop
        n := n + 1;
        insert into students.phones (student_id, number, label, is_whatsapp, sort_order)
        values (sid, x->>'number', nullif(x->>'label', ''), coalesce((x->>'is_whatsapp')::boolean, false), n)
        on conflict (student_id, number) do nothing;
        if found then st := jsonb_set(st, '{phones_new}', to_jsonb((st->>'phones_new')::int + 1)); end if;
      end loop;

      -- the application for this term (an accepted one enrolls the student by itself)
      if coalesce(s->>'grade', '') <> '' then
        if not exists (select 1 from students.applications where student_id = sid and term_id = term) then
          insert into students.applications (student_id, term_id, grade, is_new, status, papers, notes, created_by)
          values (sid, term, s->>'grade', coalesce((s->>'is_new')::boolean, true), coalesce(nullif(s->>'status', ''), 'انتظار'),
                  coalesce(nullif(s->>'papers', ''), 'ناقص'), nullif(s->>'notes', ''), inc);
          st := jsonb_set(st, '{applications_new}', to_jsonb((st->>'applications_new')::int + 1));
        elsif s->>'status' = 'مقبول' then
          update students.applications set status = 'مقبول', grade = s->>'grade'
           where student_id = sid and term_id = term and status not in ('مقبول', 'مرفوض', 'بلاك ليست');
          if found then st := jsonb_set(st, '{accepted_now}', to_jsonb((st->>'accepted_now')::int + 1)); end if;
        end if;
      end if;
     exception when others then
      -- this student only: the rest goes on
      fails := fails || jsonb_build_object('kind', 'طالب', 'name', s->>'name', 'grade', s->>'grade', 'reason', sqlerrm);
     end;
    end loop;

    -- classes and attendance
    for s in select * from jsonb_array_elements(coalesce(p->'sessions', '[]'))
    loop
     begin
      d := (s->>'date')::date;
      dayname := students.weekday_ar(d);
      select id into csid from students.class_sessions where import_key = s->>'key';
      if csid is null then
        select * into slot from public.schedule_slots sl
         where replace(sl.grade, ' ', '') = replace(s->>'grade', ' ', '') and sl.day::text = dayname
           and students.norm_name(sl.subject) = any (select students.norm_name(v) from jsonb_array_elements_text(s->'subjects') v)
           and not exists (select 1 from students.class_sessions c where c.slot_id = sl.id and c.on_date = d and c.status <> 'اتلغت')
         order by sl.starts_at limit 1;
        insert into students.class_sessions (slot_id, on_date, starts_at, ends_at, subject, kind, max_score, takes_attendance, status,
                                             teacher_ids, attendance_at, attendance_by, notes, created_by, import_key)
        values (slot.id, d, coalesce(slot.starts_at, '16:00'), coalesce(slot.ends_at, '17:00'), coalesce(nullif(s->>'subject', ''), 'حصة'),
                case when s->>'kind' = 'امتحان' then 'امتحان' else 'حصة' end, case when s->>'kind' = 'امتحان' then 100 end,
                true, 'اتعملت', coalesce(array_remove(array[slot.volunteer_id] || coalesce(slot.co_teachers, '{}'), null), '{}'),
                d + coalesce(slot.ends_at, '17:00'), inc, nullif(s->>'note', ''), inc, s->>'key')
        returning id into csid;
        insert into students.audiences (session_id, target, grade) values (csid, 'grade', s->>'grade');
        st := jsonb_set(st, '{sessions_new}', to_jsonb((st->>'sessions_new')::int + 1));
        if slot.id is not null then st := jsonb_set(st, '{sessions_linked}', to_jsonb((st->>'sessions_linked')::int + 1)); end if;
        slot := null;
      end if;

      for m in select * from jsonb_array_elements(coalesce(s->'marks', '[]'))
      loop
        sid := (ids->>(m->>'student'))::uuid;
        continue when sid is null;
        if exists (select 1 from students.attendance a where a.session_id = csid and a.student_id = sid) then
          update students.attendance set mark = m->>'mark'
           where session_id = csid and student_id = sid and recorded_by = inc and mark <> m->>'mark';
          if found then bump := 'marks_changed'; else bump := 'marks_kept'; end if;
        else
          insert into students.attendance (session_id, student_id, mark, recorded_by, recorded_at)
          values (csid, sid, m->>'mark', inc, d + time '17:00');
          bump := 'marks_new';
        end if;
        st := jsonb_set(st, array[bump], to_jsonb((st->>bump)::int + 1));
      end loop;

      update students.class_sessions cs set present_count = (
        select count(*) filter (where mk.is_present) from students.attendance a
          join students.attendance_marks mk on mk.code = a.mark where a.session_id = cs.id)
       where cs.id = csid;
     exception when others then
      fails := fails || jsonb_build_object('kind', 'حصة', 'name', concat_ws(' · ', s->>'grade', s->>'subject', s->>'date'), 'reason', sqlerrm);
      slot := null;
     end;
    end loop;

    -- weekly classes that know no grade yet take their own
    insert into students.audiences (slot_id, target, grade)
    select sl.id, 'grade', g.code from public.schedule_slots sl
      join students.grades g on replace(g.code, ' ', '') = replace(sl.grade, ' ', '')
     where not exists (select 1 from students.audiences a where a.slot_id = sl.id);

    -- warnings, quietly
    update students.enrollments e set status = 'تحذير',
           status_note = students.absences(e.student_id, term) || ' غياب (من الشيت)', status_at = now()
     where e.term_id = term and e.status = 'نشط'
       and students.absences(e.student_id, term) >= (select warn_after from students.settings);
    get diagnostics n = row_count;
    st := st || jsonb_build_object('warnings', n,
      'over_dismiss', (select count(*) from students.enrollments e where e.term_id = term
                        and students.absences(e.student_id, term) >= (select dismiss_after from students.settings)));

    st := st || jsonb_build_object('failed', fails);
    perform set_config('students.importing', 'off', true);
    if not p_apply then
      raise exception using errcode = 'P0099', message = st::text;
    end if;
  exception when sqlstate 'P0099' then
    return jsonb_build_object('applied', false) || (sqlerrm)::jsonb;
  end;
  return jsonb_build_object('applied', true) || st;
end;
$$;
revoke all on function students.import_sheet(jsonb, boolean) from public, anon;
grant execute on function students.import_sheet(jsonb, boolean) to authenticated;
