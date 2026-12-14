-- The backup now holds the Drive link (backup_config: the hash of the script's token, never the token)
-- and the list of Drive backups, so a restore brings the link back with everything else.
create or replace function app.backup_tables()
returns text[]
language sql immutable
as $$
  select array['app_settings', 'lookups', 'roles', 'volunteers', 'volunteer_private', 'volunteer_hr', 'staff_roles',
               'committee_leaders', 'group_activities', 'meetings', 'participations', 'meeting_photos', 'schedule_slots',
               'class_absences', 'certificate_requests', 'stages', 'stage_done', 'rules_acceptances', 'activity_rules',
               'rule_answers', 'tshirt_requests', 'camps', 'camp_registrations', 'recruit_log', 'registration_requests',
               'notifications', 'audit_log', 'mail_settings', 'mail_items', 'mail_log', 'volunteer_feedback', 'profile_requests', 'backup_config', 'backup_runs',
               -- students (parents before children)
               'students.settings', 'students.org_info', 'students.terms', 'students.grades', 'students.attendance_marks',
               'students.guardians', 'students.students', 'students.student_private', 'students.phones', 'students.accounts',
               'students.applications', 'students.enrollments', 'students.groups', 'students.group_members',
               'students.whatsapp_groups', 'students.class_sessions', 'students.audiences', 'students.schedule_pauses',
               'students.slot_requests', 'students.attendance', 'students.exam_results', 'students.flags', 'students.leaves',
               'students.notes', 'students.announcements', 'students.change_requests', 'students.dismissal_requests',
               'students.care_notes', 'students.family_finance', 'students.rules', 'students.rule_answers', 'students.feedback']
$$;
