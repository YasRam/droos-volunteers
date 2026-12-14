-- An older file has no value for a column added since (mail_settings.certificate_subject, not null):
-- inserting it as null failed the restore at that table. Only the columns that the file has go in,
-- so a new column takes its default.
--
-- app.backup_tables() also missed tables: the Drive file had students.care_notes / family_finance /
-- rules / rule_answers (the site's own download did not), and neither had volunteer_feedback,
-- profile_requests or students.feedback. The site file and the Drive file now hold the same tables.

create or replace function app.backup_tables()
returns text[]
language sql immutable
as $$
  select array['app_settings', 'lookups', 'roles', 'volunteers', 'volunteer_private', 'volunteer_hr', 'staff_roles',
               'committee_leaders', 'group_activities', 'meetings', 'participations', 'meeting_photos', 'schedule_slots',
               'class_absences', 'certificate_requests', 'stages', 'stage_done', 'rules_acceptances', 'activity_rules',
               'rule_answers', 'tshirt_requests', 'camps', 'camp_registrations', 'recruit_log', 'registration_requests',
               'notifications', 'audit_log', 'mail_settings', 'mail_items', 'mail_log', 'volunteer_feedback', 'profile_requests',
               -- students (parents before children)
               'students.settings', 'students.org_info', 'students.terms', 'students.grades', 'students.attendance_marks',
               'students.guardians', 'students.students', 'students.student_private', 'students.phones', 'students.accounts',
               'students.applications', 'students.enrollments', 'students.groups', 'students.group_members',
               'students.whatsapp_groups', 'students.class_sessions', 'students.audiences', 'students.schedule_pauses',
               'students.slot_requests', 'students.attendance', 'students.exam_results', 'students.flags', 'students.leaves',
               'students.notes', 'students.announcements', 'students.change_requests', 'students.dismissal_requests',
               'students.care_notes', 'students.family_finance', 'students.rules', 'students.rule_answers', 'students.feedback']
$$;
create or replace function public.restore_part(p_table text, p_rows jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare cols text; n bigint; r record; lax jsonb;
begin
  if not app.may_restore() then
    raise exception 'محتاج صلاحية النسخ الاحتياطي' using errcode = '42501';
  end if;
  if not (p_table = any (app.backup_tables())) then
    raise exception 'جدول مش معروف: %', p_table using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('name', conname, 'def', pg_get_constraintdef(oid))), '[]')
    into lax from pg_constraint
   where contype = 'c' and not convalidated and conrelid = app.backup_rel(p_table)::regclass;
  for r in select * from jsonb_to_recordset(lax) as (name text, def text) loop
    execute format('alter table %s drop constraint %I', app.backup_rel(p_table), r.name);
  end loop;
  execute format('alter table %s disable trigger user', app.backup_rel(p_table));

  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
    from information_schema.columns
   where table_schema = app.backup_schema(p_table) and table_name = app.backup_name(p_table) and is_generated = 'NEVER'
     and column_name in (select jsonb_object_keys(e) from jsonb_array_elements(p_rows) e);
  execute format(
    'insert into %s (%s) overriding system value select %s from jsonb_populate_recordset(null::%s, $1)',
    app.backup_rel(p_table), cols, cols, app.backup_rel(p_table)) using p_rows;
  get diagnostics n = row_count;

  execute format('alter table %s enable trigger user', app.backup_rel(p_table));
  for r in select * from jsonb_to_recordset(lax) as (name text, def text) loop
    execute format('alter table %s add constraint %I %s not valid', app.backup_rel(p_table), r.name, r.def);
  end loop;
  return n;
end;
$$;
