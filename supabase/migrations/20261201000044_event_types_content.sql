-- =====================================================================
-- 44) Event types stay a short list; content preparation goes with its class.
--
--  1) An interview is «مقابلة جديدة» for both sides; who was interviewed goes to the notes
--     (it used to add «مقابلة <name>» as a new type every time).
--  2) Meetings keep the committee in the notes, not as the type (it added «HR», «فريق العمل» ...).
--     Both no longer collide in the one-per-day rule: each interview / meeting counts.
--  3) «تحضير محتوى» belongs to its class: the class row carries content_on (the day it was
--     prepared); its preparation row is created, moved and deleted with it (content_of).
--     Each event says in the settings whether it comes with a preparation (with_content);
--     the weekly classes record theirs on the class day.
-- =====================================================================

-- ---------------------------------------------------------------------
-- columns
-- ---------------------------------------------------------------------
alter table public.lookups add column if not exists with_content boolean not null default false;
comment on column public.lookups.with_content is 'للحدث: بيتسجل معاه «تحضير محتوى» (من الإعدادات).';
update public.lookups set with_content = true
 where list = 'الحدث' and form = 'teaching' and value <> 'تحضير محتوى';

alter table public.participations
  add column if not exists content_on date,
  add column if not exists content_of uuid references public.participations (id) on delete cascade;
comment on column public.participations.content_on is 'اتحضّر المحتوى يوم (للحصة). فاضي = من غير تحضير.';
comment on column public.participations.content_of is 'التحضير ده تبع الحصة دي: بيتعمل ويتمسح معاها.';
create index if not exists participations_content_of on public.participations (content_of) where content_of is not null;

-- one per volunteer / day / event / type / grade, except that each interview and each meeting counts
drop index if exists public.participations_no_duplicate;
create unique index participations_no_duplicate
  on public.participations (volunteer_id, activity_date, event, coalesce(subject, ''), coalesce(grade, ''),
                            coalesce(meeting_id::text, ''), coalesce(case when auto_ref like 'interview:%' then auto_ref end, ''))
  where status <> 'rejected';

-- ---------------------------------------------------------------------
-- 1) interviews
-- ---------------------------------------------------------------------
create or replace function app.interview_participations()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  ref text := 'interview:' || new.volunteer_id;
  ev text := coalesce((select value from public.lookups where list = 'الحدث' and value in ('انترفيو', 'إنترفيو') order by sort_order limit 1), 'انترفيو');
  who text := (select full_name_ar from public.volunteers where id = new.volunteer_id);
  boss text := (select full_name_ar from public.volunteers where id = new.interviewer_id);
begin
  if new.interviewer_id is not null then
    new.interviewer := coalesce(boss, new.interviewer);
  end if;
  if tg_op = 'UPDATE' and new.interview_date is not distinct from old.interview_date
     and new.interviewer_id is not distinct from old.interviewer_id then
    return new;
  end if;
  perform app.begin_internal();
  delete from public.participations where auto_ref = ref;
  if new.interview_date is not null then
    insert into public.participations (volunteer_id, activity_date, event, subject, notes, place, status, method, auto_ref, created_by, reviewed_by, reviewed_at)
    select x.vid, new.interview_date, ev, 'مقابلة جديدة', x.note, 'الفرع', 'accepted', 'group', ref, app.email(), app.email(), now()
      from (values (new.volunteer_id, 'مع ' || boss), (new.interviewer_id, 'عمل مقابلة لـ ' || who)) as x(vid, note)
     where x.vid is not null
    on conflict do nothing;
  end if;
  perform app.end_internal();
  return new;
end;
$$;

update public.participations p
   set subject = 'مقابلة جديدة', notes = coalesce(p.notes, 'عمل ' || p.subject || '')
 where p.auto_ref like 'interview:%' and p.subject like 'مقابلة %' and p.subject <> 'مقابلة جديدة';

-- ---------------------------------------------------------------------
-- 2) meetings: the committee in the notes
-- ---------------------------------------------------------------------
create or replace function app.meeting_subject_to_notes()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.meeting_id is not null and new.subject is not null then
    new.notes := 'لجنة ' || new.subject;
    new.subject := null;
  end if;
  return new;
end;
$$;
drop trigger if exists participations_a_meeting_notes on public.participations;
create trigger participations_a_meeting_notes before insert or update of subject on public.participations
  for each row execute function app.meeting_subject_to_notes();

select app.begin_internal();
update public.participations set subject = subject where meeting_id is not null and subject is not null;
select app.end_internal();

-- the types list learns only from what people typed
create or replace function app.remember_event_type()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.auto_ref is not null or new.meeting_id is not null or new.content_of is not null or new.event = 'انترفيو' then
    return new;
  end if;
  if new.status = 'accepted' and nullif(btrim(new.subject), '') is not null then
    insert into public.lookups (list, value, parent, sort_order)
    select 'نوع الحدث', part, new.event,
           coalesce((select max(sort_order) + 1 from public.lookups where list = 'نوع الحدث'), 0)
    from (select distinct btrim(x) as part from unnest(string_to_array(new.subject, '،')) x) s
    where s.part <> ''
    on conflict on constraint lookups_unique do nothing;
  end if;
  return new;
end;
$$;

delete from public.lookups
 where list = 'نوع الحدث'
   and ((parent in ('انترفيو', 'إنترفيو') and value <> 'مقابلة جديدة')
        or parent in (select value from public.lookups where list = 'الحدث' and value in ('أجتماع', 'اجتماع', 'يوم عائلي')));
insert into public.lookups (list, value, parent, sort_order, is_active)
select 'نوع الحدث', 'مقابلة جديدة', 'انترفيو', 0, true
 where exists (select 1 from public.lookups where list = 'الحدث' and value = 'انترفيو')
on conflict on constraint lookups_unique do update set is_active = true;

-- ---------------------------------------------------------------------
-- 3) content preparation with its class
-- ---------------------------------------------------------------------
create or replace function app.sync_content()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  wants boolean;
  was boolean := current_setting('app.internal', true) = 'on';
begin
  wants := new.content_on is not null and new.status <> 'rejected'
           and exists (select 1 from public.lookups where list = 'الحدث' and value = new.event and with_content);
  if not was then perform app.begin_internal(); end if;
  if not wants then
    delete from public.participations where content_of = new.id;
  elsif exists (select 1 from public.participations where content_of = new.id) then
    update public.participations
       set volunteer_id = new.volunteer_id, activity_date = new.content_on, subject = new.subject, grade = new.grade,
           place = new.place, status = new.status, reviewed_by = new.reviewed_by, reviewed_at = new.reviewed_at, updated_at = now()
     where content_of = new.id;
  else
    insert into public.participations (volunteer_id, activity_date, event, subject, grade, place, status, method,
                                       created_by, reviewed_by, reviewed_at, content_of)
    values (new.volunteer_id, new.content_on, 'تحضير محتوى', new.subject, new.grade, new.place, new.status, new.method,
            new.created_by, new.reviewed_by, new.reviewed_at, new.id)
    on conflict do nothing;
  end if;
  if not was then perform app.end_internal(); end if;
  return null;
end;
$$;
drop trigger if exists participations_content on public.participations;
create trigger participations_content
  after insert or update of content_on, event, subject, grade, place, status, volunteer_id on public.participations
  for each row when (new.content_of is null) execute function app.sync_content();

-- A preparation row follows its class: edited from the class only.
create or replace function app.content_follows_class()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- deleting the class deletes its preparation (the class is already gone then)
  if not app.is_internal() and exists (select 1 from public.participations where id = old.content_of) then
    raise exception 'التحضير ده تبع حصة: عدّله أو امسحه من الحصة نفسها' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
drop trigger if exists participations_content_guard on public.participations;
create trigger participations_content_guard before update or delete on public.participations
  for each row when (old.content_of is not null) execute function app.content_follows_class();

-- Link the preparations saved until now with their class: same volunteer, type and grade,
-- saved together (same minute), prepared on or before the class.
alter table public.participations disable trigger participations_content;
alter table public.participations disable trigger participations_content_guard;
with pairs as (
  select distinct on (c.id) c.id prep, t.id class_id, c.activity_date
    from public.participations c
    join public.participations t
      on t.volunteer_id = c.volunteer_id and t.event <> 'تحضير محتوى'
     and coalesce(t.subject, '') = coalesce(c.subject, '') and coalesce(t.grade, '') = coalesce(c.grade, '')
     and t.activity_date >= c.activity_date and t.activity_date <= c.activity_date + 14
     and abs(extract(epoch from t.created_at - c.created_at)) < 120
     and t.content_of is null
   where c.event = 'تحضير محتوى' and c.content_of is null
   order by c.id, abs(extract(epoch from t.created_at - c.created_at))
)
, linked as (
  update public.participations p set content_of = pairs.class_id from pairs where p.id = pairs.prep returning p.content_of, p.activity_date
)
update public.participations t set content_on = l.activity_date from linked l where t.id = l.content_of;
alter table public.participations enable trigger participations_content;
alter table public.participations enable trigger participations_content_guard;

-- The volunteers' group form passes the preparation day too.
create or replace function public.register_activity(p_activity jsonb, p_volunteer_ids uuid[])
returns jsonb
language plpgsql security invoker
set search_path = ''
as $$
declare
  ids        uuid[] := array(select distinct unnest(p_volunteer_ids));
  group_id   uuid;
  inserted   uuid[];
  a_date     date := coalesce((p_activity ->> 'activity_date')::date, app.today());
begin
  if not app.has_perm('attendance.register') then
    raise exception 'محتاج صلاحية تسجيل الحضور' using errcode = '42501';
  end if;
  if coalesce(array_length(ids, 1), 0) = 0 then
    raise exception 'اختار متطوع واحد على الأقل';
  end if;
  if nullif(p_activity ->> 'event', '') is null then
    raise exception 'اختار الحدث';
  end if;

  if array_length(ids, 1) > 1 then
    insert into public.group_activities (activity_date, event, subject, place, grade, beneficiaries, notes, created_by)
    values (a_date, p_activity ->> 'event', nullif(p_activity ->> 'subject', ''), nullif(p_activity ->> 'place', ''),
            nullif(p_activity ->> 'grade', ''), nullif(p_activity ->> 'beneficiaries', '')::int,
            nullif(p_activity ->> 'notes', ''), app.email())
    returning id into group_id;
  end if;

  with ins as (
    insert into public.participations
      (volunteer_id, activity_date, event, subject, place, grade, beneficiaries, duration_minutes, notes, method, group_activity_id, content_on)
    select vid, a_date, p_activity ->> 'event', nullif(p_activity ->> 'subject', ''), nullif(p_activity ->> 'place', ''),
           nullif(p_activity ->> 'grade', ''), nullif(p_activity ->> 'beneficiaries', '')::int,
           nullif(p_activity ->> 'duration_minutes', '')::int,
           nullif(p_activity ->> 'notes', ''),
           case when group_id is null then 'individual' else 'group' end::public.entry_method,
           group_id, nullif(p_activity ->> 'content_on', '')::date
    from unnest(ids) as vid
    on conflict do nothing
    returning volunteer_id
  )
  select coalesce(array_agg(volunteer_id), '{}') into inserted from ins;

  return jsonb_build_object(
    'group_id', group_id,
    'inserted', coalesce(array_length(inserted, 1), 0),
    'skipped_ids', to_jsonb(array(select x from unnest(ids) x where not x = any (inserted)))
  );
end;
$$;

-- Weekly classes: the preparation is recorded on the class day when the event comes with one.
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
  prep boolean;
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
    prep := exists (select 1 from public.lookups where list = 'الحدث' and value = ev and with_content);
    who := case when cs.substitute_id is not null then array[cs.substitute_id] else cs.teacher_ids end;
    insert into public.participations (volunteer_id, activity_date, event, subject, grade, place, beneficiaries, status, method,
                                       auto_ref, created_by, reviewed_by, reviewed_at, content_on)
    select v, cs.on_date, ev, cs.subject, s.grade, coalesce(s.place, 'الفرع'),
           nullif(coalesce(present, 0) + coalesce(cs.guardians_present, 0), 0), 'accepted', 'group',
           ref, cs.attendance_by, cs.attendance_by, now(), case when prep then cs.on_date end
      from unnest(who) v
    on conflict do nothing;
  end if;
  perform app.end_internal();
end;
$$;
