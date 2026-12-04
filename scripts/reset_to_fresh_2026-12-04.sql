-- Reset to a fresh install (4 Dec 2026): keep a full copy first, keep the two admin accounts.
-- 1) full copy of every table, kept inside the database (schema not exposed by the API)
create schema backup_20261204;
do $$ declare r record; begin
  for r in select schemaname s, tablename t from pg_tables where schemaname in ('public', 'students') loop
    execute format('create table backup_20261204.%I as table %I.%I', r.s || '__' || r.t, r.s, r.t);
  end loop;
  execute 'create table backup_20261204.auth_users as select id, email, created_at, last_sign_in_at from auth.users';
end $$;
revoke all on schema backup_20261204 from public, anon, authenticated;

-- 2) the admins who will enter the data again
create temp table keep_staff as
  select email, full_name, role, active from public.staff_roles
   where email in ('droosmng@gmail.com', 'y.r.a.elnobe@gmail.com') and role = 'admin';

-- 3) empty every table (the push keys and the backup link stay), numbering from 1 again
do $$ declare list text; s record; begin
  select string_agg(format('%I.%I', schemaname, tablename), ', ') into list
    from pg_tables where schemaname in ('public', 'students') and tablename not in ('push_config', 'backup_config');
  execute 'truncate ' || list || ' restart identity cascade';
  for s in select schemaname, sequencename from pg_sequences where schemaname in ('public', 'students') loop
    execute format('alter sequence %I.%I restart', s.schemaname, s.sequencename);
  end loop;
end $$;

-- 4) the defaults of a fresh install
INSERT INTO public.app_settings (key, value) VALUES ('report_sheet_eval', NULL);
INSERT INTO public.app_settings (key, value) VALUES ('report_sheet_meetings', NULL);
INSERT INTO public.app_settings (key, value) VALUES ('rules_text', NULL);
INSERT INTO public.app_settings (key, value) VALUES ('rules_version', '1');
INSERT INTO public.app_settings (key, value) VALUES ('join_form', '{"intro": "املا بياناتك وفريق الـ HR هيتواصل معاك. لو اتسجلت قبل كده ابعت بياناتك الجديدة عادي.", "title": "التطوع في نشاط دروس التقوية", "fields": {"job": "optional", "area": "optional", "email": "optional", "facebook": "optional", "whatsapp": "optional", "study_year": "optional", "full_name_en": "optional", "qualification": "optional", "referral_source": "optional", "availability_notes": "optional"}, "success_title": "بياناتك وصلت 🎉", "whatsapp_link": "", "success_message": "فريق الـ HR هيتواصل معاك على رقمك عشان نحدد ميعاد المقابلة. ادخل جروب الواتساب عشان توصلك أخبار النشاط."}');
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (13, 'السنة الدراسية للمتطوع', 'طالب ثانوي', NULL, 1, true, NULL, NULL, NULL, false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (14, 'السنة الدراسية للمتطوع', 'سنة أولى جامعة', NULL, 2, true, NULL, NULL, NULL, false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (15, 'السنة الدراسية للمتطوع', 'سنة تانية جامعة', NULL, 3, true, NULL, NULL, NULL, false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (16, 'السنة الدراسية للمتطوع', 'سنة تالتة جامعة', NULL, 4, true, NULL, NULL, NULL, false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (17, 'السنة الدراسية للمتطوع', 'سنة رابعة جامعة', NULL, 5, true, NULL, NULL, NULL, false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (18, 'السنة الدراسية للمتطوع', 'سنة خامسة جامعة', NULL, 6, true, NULL, NULL, NULL, false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (19, 'السنة الدراسية للمتطوع', 'خريج', NULL, 7, true, NULL, NULL, NULL, false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (24, 'الحدث', 'يوم رياضي', NULL, 105, true, NULL, 'optional', 'sports', false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (26, 'الحدث', 'رحلة', NULL, 107, true, NULL, 'optional', 'trips', false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (21, 'الحدث', 'حصة سلوكية', NULL, 102, true, NULL, 'optional', 'behavior', false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (22, 'الحدث', 'ندوة دينية', NULL, 103, true, NULL, 'optional', 'religious', false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (23, 'الحدث', 'تحفيظ قرآن وسيرة', NULL, 104, true, NULL, 'optional', 'quran', false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (25, 'الحدث', 'كرنفال ودعاية', NULL, 106, true, NULL, 'optional', 'media', false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (27, 'الحدث', 'ايفينت', NULL, 108, true, NULL, 'optional', 'events', false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (28, 'الحدث', 'يوم عائلي', NULL, 150, true, NULL, 'optional', NULL, false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (30, 'لمين', 'الكل', NULL, 1, true, NULL, NULL, NULL, false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (31, 'لمين', 'بنات بس', NULL, 2, true, NULL, NULL, NULL, false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (32, 'لمين', 'ولاد بس', NULL, 3, true, NULL, NULL, NULL, false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (35, 'نوع الحصة', 'تدريس', NULL, 1, true, NULL, NULL, NULL, false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (34, 'نوع الحصة', 'تأسيس', NULL, 2, true, NULL, NULL, NULL, false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (37, 'نوع الحصة', 'كورس', NULL, 3, true, NULL, NULL, NULL, false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (38, 'نوع الحصة', 'امتحان', NULL, 4, true, NULL, NULL, NULL, false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (39, 'نوع الحصة', 'ورشة', NULL, 5, true, NULL, NULL, NULL, false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (40, 'نوع الحصة', 'ندوة', NULL, 6, true, NULL, NULL, NULL, false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (20, 'الحدث', 'ورشة فنية', NULL, 101, true, NULL, 'optional', 'workshop', false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (41, 'الحدث', 'ندوة', NULL, 120, true, NULL, 'optional', 'events', false);
INSERT INTO public.lookups (id, list, value, parent, sort_order, is_active, link, form, report_column, with_content) OVERRIDING SYSTEM VALUE VALUES (1, 'الحدث', 'كامب', NULL, 1, false, NULL, 'optional', 'camps', false);
INSERT INTO public.mail_settings (id, enabled, management_email, followup_subject, followup_body, edits_body, access_subject, updates_subject, requests_subject, error_email, updated_at, updated_by) VALUES (true, false, NULL, 'الميل الشهرى للمتابعة مع نشاط دروس التقويه {month}/{year}', 'مرفق ملف فيه المتابعة اليومية الجديدة.', 'مرفق ملف فيه التعديلات على المتابعة اللي اتبعتت قبل كده.', NULL, NULL, NULL, 'y.r.a.elnobe@gmail.com', '2026-12-04 13:23:38.877123+00', NULL);
INSERT INTO public.roles (key, name, description, permissions, is_builtin, sort_order, created_at) VALUES ('management', 'إدارة', 'يشوف كل حاجة ما عدا ملاحظات الـ HR، ومش بيعدّل', '{attendance.view_all,data.export,directory.view,hr.view,log.view,national_id.view,stats.view,students.view_all,students.view_contacts,volunteers.view_all}', true, 4, '2026-12-04 13:23:37.437109+00');
INSERT INTO public.roles (key, name, description, permissions, is_builtin, sort_order, created_at) VALUES ('organizer', 'تنظيم', 'يسجّل حضور ويوافق على الطلبات (آخر 7 أيام)', '{absences.review,attendance.register,attendance.review,directory.view,meetings.manage,stats.view,students.attendance,students.flags,students.review,students.view_all}', true, 5, '2026-12-04 13:23:37.437109+00');
INSERT INTO public.roles (key, name, description, permissions, is_builtin, sort_order, created_at) VALUES ('admin', 'أدمن', 'كل حاجة', '{rules.manage,students.flags,absences.review,attendance.view_all,backup.manage,students.view_sensitive,students.attendance,hr.view,schedule.edit,directory.view,camps.manage,volunteers.view_all,volunteers.edit,roles.manage,settings.manage,students.view_contacts,tshirts.manage,recruit.manage,stages.manage,meetings.manage,data.import,national_id.view,attendance.any_date,log.view,attendance.register,stats.view,certificates.review,national_id.edit,hr.edit,attendance.delete,students.accounts,accounts.password,students.review,hr.notes,mail.management,attendance.review,data.export,students.edit,students.view_all,students.flags_lift,students.finance}', true, 1, '2026-12-04 13:23:37.437109+00');
INSERT INTO public.roles (key, name, description, permissions, is_builtin, sort_order, created_at) VALUES ('committee_leader', 'ليدر لجنة', 'بتتطبق لوحدها على كل ليدر لجنة (فوق اللي بيعمله على لجنته)', '{}', true, 60, '2026-12-04 13:23:38.224646+00');
INSERT INTO public.roles (key, name, description, permissions, is_builtin, sort_order, created_at) VALUES ('committee_deputy', 'نائب ليدر لجنة', 'بتتطبق لوحدها على كل نائب ليدر لجنة (فوق اللي بيعمله على لجنته)', '{}', true, 61, '2026-12-04 13:23:38.224646+00');
INSERT INTO public.roles (key, name, description, permissions, is_builtin, sort_order, created_at) VALUES ('hr', 'HR', 'كل حاجة، ومنها بيانات المقابلة', '{absences.review,accounts.password,attendance.any_date,attendance.delete,attendance.register,attendance.review,attendance.view_all,camps.manage,certificates.review,data.export,data.import,directory.view,hr.edit,hr.notes,hr.view,log.view,meetings.manage,national_id.edit,national_id.view,recruit.manage,roles.manage,rules.manage,schedule.edit,settings.manage,stages.manage,stats.view,students.attendance,students.edit,students.flags,students.review,students.view_all,students.view_contacts,tshirts.manage,volunteers.edit,volunteers.view_all}', true, 3, '2026-12-04 13:23:37.437109+00');
INSERT INTO public.roles (key, name, description, permissions, is_builtin, sort_order, created_at) VALUES ('activity_leader', 'ليدر نشاط', 'كل حاجة زي الأدمن', '{rules.manage,students.flags,absences.review,attendance.view_all,students.view_sensitive,students.attendance,hr.view,schedule.edit,directory.view,camps.manage,volunteers.view_all,volunteers.edit,roles.manage,settings.manage,students.view_contacts,tshirts.manage,recruit.manage,stages.manage,meetings.manage,data.import,national_id.view,attendance.any_date,log.view,attendance.register,stats.view,certificates.review,national_id.edit,hr.edit,attendance.delete,students.accounts,accounts.password,students.review,hr.notes,mail.management,attendance.review,data.export,students.edit,students.view_all,students.flags_lift,students.finance}', true, 2, '2026-12-04 13:23:37.437109+00');
INSERT INTO public.stages (key, name, description, source, self_complete, sort_order, is_active, is_builtin) VALUES ('registered', 'التسجيل', 'بياناتك اتسجلت في النشاط', 'registered', false, 10, true, true);
INSERT INTO public.stages (key, name, description, source, self_complete, sort_order, is_active, is_builtin) VALUES ('interview', 'المقابلة', 'مقابلة مع الـ HR', 'interview', false, 20, true, true);
INSERT INTO public.stages (key, name, description, source, self_complete, sort_order, is_active, is_builtin) VALUES ('rules', 'الموافقة على قواعد النشاط', 'اقرا قواعد النشاط ووافق عليها', 'rules', true, 30, true, true);
INSERT INTO public.stages (key, name, description, source, self_complete, sort_order, is_active, is_builtin) VALUES ('joined_group', 'جروب الواتساب', 'ادخل جروب النشاط وجروب لجنتك', 'joined_group', true, 40, true, true);
INSERT INTO public.stages (key, name, description, source, self_complete, sort_order, is_active, is_builtin) VALUES ('first_activity', 'أول مشاركة', 'سجّل حضورك في أول نشاط', 'first_activity', false, 50, true, true);
INSERT INTO public.stages (key, name, description, source, self_complete, sort_order, is_active, is_builtin) VALUES ('committee_test', 'اختبار اللجنة', 'اختبار اللجنة الأساسية', 'committee_test', false, 60, true, true);
INSERT INTO public.stages (key, name, description, source, self_complete, sort_order, is_active, is_builtin) VALUES ('tshirt', 'التيشيرت', 'اطلب تيشيرت النشاط', 'tshirt', true, 70, true, true);
INSERT INTO public.stages (key, name, description, source, self_complete, sort_order, is_active, is_builtin) VALUES ('minicamp', 'الميني كامب', 'احضر ميني كامب', 'minicamp', true, 80, true, true);
INSERT INTO public.stages (key, name, description, source, self_complete, sort_order, is_active, is_builtin) VALUES ('accepted', 'القبول', 'بتبقى «مقبول» بعد فترة الاختبار', 'accepted', false, 90, true, true);
INSERT INTO public.stages (key, name, description, source, self_complete, sort_order, is_active, is_builtin) VALUES ('camp', 'الكامب', 'احضر الكامب', 'camp', true, 85, true, true);
INSERT INTO public.stages (key, name, description, source, self_complete, sort_order, is_active, is_builtin) VALUES ('graduation', 'حفلة التخرج', 'احضر حفلة التخرج', 'graduation', true, 95, true, true);
INSERT INTO students.attendance_marks (code, description, is_present, counts_absence, is_violation, sort_order, is_active) VALUES ('حاضر', 'حضر الحصة', true, false, false, 1, true);
INSERT INTO students.attendance_marks (code, description, is_present, counts_absence, is_violation, sort_order, is_active) VALUES ('غائب', 'لم يحضر بدون عذر', false, true, true, 2, true);
INSERT INTO students.attendance_marks (code, description, is_present, counts_absence, is_violation, sort_order, is_active) VALUES ('معتذر', 'لم يحضر بعذر', false, false, false, 3, true);
INSERT INTO students.attendance_marks (code, description, is_present, counts_absence, is_violation, sort_order, is_active) VALUES ('تأخير', 'حضر ولكن تأخر', true, false, true, 4, true);
INSERT INTO students.attendance_marks (code, description, is_present, counts_absence, is_violation, sort_order, is_active) VALUES ('كارنيه', 'لم يحضر الكارنيه وتم السماح له بالحضور', true, false, true, 5, true);
INSERT INTO students.attendance_marks (code, description, is_present, counts_absence, is_violation, sort_order, is_active) VALUES ('واجب', 'لم يحل الواجب وتم السماح له بالحضور', true, false, true, 6, true);
INSERT INTO students.attendance_marks (code, description, is_present, counts_absence, is_violation, sort_order, is_active) VALUES ('شغب', 'حضر الحصة وتم طرده بسبب شغب', true, false, true, 7, true);
INSERT INTO students.attendance_marks (code, description, is_present, counts_absence, is_violation, sort_order, is_active) VALUES ('طرد', 'تم طرده قبل حضور الحصة', false, false, true, 8, true);
INSERT INTO students.attendance_marks (code, description, is_present, counts_absence, is_violation, sort_order, is_active) VALUES ('إجازة', 'في إجازة (بتتسجل لوحدها)', false, false, false, 9, true);
INSERT INTO students.attendance_marks (code, description, is_present, counts_absence, is_violation, sort_order, is_active) VALUES ('فصل مؤقت', 'مفصول فصل مؤقت (بتتسجل لوحدها)', false, false, false, 10, true);
INSERT INTO students.grades (code, sort_order, is_active) VALUES ('1 ب', 1, true);
INSERT INTO students.grades (code, sort_order, is_active) VALUES ('2 ب', 2, true);
INSERT INTO students.grades (code, sort_order, is_active) VALUES ('3 ب', 3, true);
INSERT INTO students.grades (code, sort_order, is_active) VALUES ('4 ب', 4, true);
INSERT INTO students.grades (code, sort_order, is_active) VALUES ('5 ب', 5, true);
INSERT INTO students.grades (code, sort_order, is_active) VALUES ('6 ب', 6, true);
INSERT INTO students.grades (code, sort_order, is_active) VALUES ('1 ع', 7, true);
INSERT INTO students.grades (code, sort_order, is_active) VALUES ('2 ع', 8, true);
INSERT INTO students.grades (code, sort_order, is_active) VALUES ('3 ع', 9, true);
INSERT INTO students.org_info (id, name, phone, address, about, updated_at, updated_by, whatsapp, facebook, map_link, hours) VALUES (true, 'نشاط دروس تقوية — جمعية رسالة، فرع إسكندرية', NULL, NULL, NULL, '2026-12-04 13:23:38.638132+00', NULL, NULL, NULL, NULL, NULL);
INSERT INTO students.rules (id, body, sort_order, version, is_active, created_at, updated_at) VALUES ('b8629e83-9a44-4def-8d5c-b5a5e7601cbf', 'الحضور في ميعاد الحصة بالظبط، والتأخير بيتسجل على الطالب.', 1, 1, true, '2026-12-04 13:23:39.093805+00', '2026-12-04 13:23:39.093805+00');
INSERT INTO students.rules (id, body, sort_order, version, is_active, created_at, updated_at) VALUES ('79a944a4-7cc5-44b7-b046-17f6dc340323', 'الغياب من غير عذر بيتحسب، ولما يوصل 3 مرات بيتبعت تحذير لولي الأمر، ولو الغياب كمّل ممكن الطالب يتفصل من النشاط.', 2, 1, true, '2026-12-04 13:23:39.093805+00', '2026-12-04 13:23:39.093805+00');
INSERT INTO students.rules (id, body, sort_order, version, is_active, created_at, updated_at) VALUES ('5d7317e4-83d6-4f97-955b-3f15ae351be9', 'لو الطالب مش هيقدر يحضر، ولي الأمر يبلّغ التنظيم قبل الحصة عشان الغياب يتسجل بعذر.', 3, 1, true, '2026-12-04 13:23:39.093805+00', '2026-12-04 13:23:39.093805+00');
INSERT INTO students.rules (id, body, sort_order, version, is_active, created_at, updated_at) VALUES ('a1a4e87e-1962-4cd6-89a5-ac85febd03be', 'الكارنيه لازم يكون مع الطالب في كل حصة.', 4, 1, true, '2026-12-04 13:23:39.093805+00', '2026-12-04 13:23:39.093805+00');
INSERT INTO students.rules (id, body, sort_order, version, is_active, created_at, updated_at) VALUES ('e2319900-63b8-40f1-aace-ef286bdae177', 'الطالب يحل الواجب المطلوب منه قبل الحصة اللي بعدها.', 5, 1, true, '2026-12-04 13:23:39.093805+00', '2026-12-04 13:23:39.093805+00');
INSERT INTO students.rules (id, body, sort_order, version, is_active, created_at, updated_at) VALUES ('5327f105-6275-4efc-975e-38edaf3a7da0', 'احترام المتطوعين والزملاء والمكان. الشغب أو قلة الأدب ممكن يخلّي الطالب يطلع من الحصة، ولو اتكرر ممكن يتفصل.', 6, 1, true, '2026-12-04 13:23:39.093805+00', '2026-12-04 13:23:39.093805+00');
INSERT INTO students.rules (id, body, sort_order, version, is_active, created_at, updated_at) VALUES ('9e1bff64-0c4d-44ae-9048-8ab863b538b3', 'المحافظة على المكان والأدوات، وأي تلفيات ولي الأمر مسئول عنها.', 7, 1, true, '2026-12-04 13:23:39.093805+00', '2026-12-04 13:23:39.093805+00');
INSERT INTO students.rules (id, body, sort_order, version, is_active, created_at, updated_at) VALUES ('5ea09f7e-9bd7-4280-ac0d-d815e202b8aa', 'ممنوع الموبايل أثناء الحصة إلا بإذن المتطوع.', 8, 1, true, '2026-12-04 13:23:39.093805+00', '2026-12-04 13:23:39.093805+00');
INSERT INTO students.rules (id, body, sort_order, version, is_active, created_at, updated_at) VALUES ('1bd51d21-0f3e-4533-9686-58e5dbc8e1db', 'الطالب ميمشيش قبل آخر الحصة إلا بإذن من التنظيم أو بحضور ولي الأمر.', 9, 1, true, '2026-12-04 13:23:39.093805+00', '2026-12-04 13:23:39.093805+00');
INSERT INTO students.rules (id, body, sort_order, version, is_active, created_at, updated_at) VALUES ('2ff5bb2f-8dd5-4a77-9646-2ae868b74576', 'ولي الأمر يحضر لما التنظيم يطلبه، ويرد على تليفونات ورسايل النشاط.', 10, 1, true, '2026-12-04 13:23:39.093805+00', '2026-12-04 13:23:39.093805+00');
INSERT INTO students.rules (id, body, sort_order, version, is_active, created_at, updated_at) VALUES ('f1d70899-40ad-4131-8403-619056ec605c', 'بيانات الطالب وولي الأمر وأرقام التليفونات تكون صحيحة، وأي تغيير يتبلّغ للتنظيم.', 11, 1, true, '2026-12-04 13:23:39.093805+00', '2026-12-04 13:23:39.093805+00');
INSERT INTO students.rules (id, body, sort_order, version, is_active, created_at, updated_at) VALUES ('62644a8a-8235-46a0-85fb-fdf0fd02a800', 'النشاط مجاني بالكامل، وممنوع دفع أي فلوس أو هدايا للمتطوعين.', 12, 1, true, '2026-12-04 13:23:39.093805+00', '2026-12-04 13:23:39.093805+00');
INSERT INTO students.settings (id, warn_after, dismiss_after) VALUES (true, 3, 5);

-- numbering continues after the defaults
do $$ declare c record; m bigint; begin
  for c in select n.nspname s, t.relname tb, a.attname col, pg_get_serial_sequence(format('%I.%I', n.nspname, t.relname), a.attname) seq
             from pg_attribute a join pg_class t on t.oid = a.attrelid join pg_namespace n on n.oid = t.relnamespace
            where n.nspname in ('public', 'students') and t.relkind = 'r' and a.attnum > 0 and not a.attisdropped
              and pg_get_serial_sequence(format('%I.%I', n.nspname, t.relname), a.attname) is not null loop
    execute format('select max(%I) from %I.%I', c.col, c.s, c.tb) into m;
    if m is not null then perform setval(c.seq, m); end if;
  end loop;
end $$;

-- 5) the admins back
insert into public.staff_roles (email, full_name, role, active) select email, full_name, role, active from keep_staff;

-- 6) sign-in accounts of everyone else
delete from auth.users where email not in ('droosmng@gmail.com', 'y.r.a.elnobe@gmail.com');

select json_build_object(
  'volunteers', (select count(*) from public.volunteers), 'participations', (select count(*) from public.participations),
  'students', (select count(*) from students.students), 'lookups', (select count(*) from public.lookups),
  'roles', (select count(*) from public.roles), 'staff', (select json_agg(email) from public.staff_roles),
  'auth_users', (select count(*) from auth.users),
  'backup_tables', (select count(*) from pg_tables where schemaname = 'backup_20261204'),
  'backup_volunteers', (select count(*) from backup_20261204.public__volunteers)
)::text j;
