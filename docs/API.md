# APIs نشاط دروس التقوية

كل حاجة في السيستم بتتكلم مع Supabase. أي تطبيق تاني (موبايل، بوت، شيت، سيستم تاني) يقدر يستخدم نفس الـ APIs بنفس الصلاحيات، لأن الحماية كلها في الداتابيز (RLS ودوال بتتأكد من الصلاحية)، مش في الموقع.

## الأساسيات

| الحاجة | القيمة |
| --- | --- |
| Base URL | `https://vxeseshwjcnenddhiuby.supabase.co` |
| المفتاح العام | `anon key` من Supabase ← Project Settings ← API (مسموح يبقى في أي تطبيق) |
| الهوية | `Authorization: Bearer <access_token>` بعد الدخول، ومن غيره إنت anon |
| الـ schemas | `public` (المتطوعين) و`students` (الطلاب): ابعت `Accept-Profile: students` للقراءة و`Content-Profile: students` للكتابة |
| الأسهل | `@supabase/supabase-js` (أو Flutter/Swift/Kotlin/Python SDKs) بدل HTTP بإيدك |

> ممنوع يتحط `service_role key` في أي تطبيق: ده بيعدّي كل الصلاحيات.

```js
import { createClient } from '@supabase/supabase-js'
const sb = createClient('https://vxeseshwjcnenddhiuby.supabase.co', ANON_KEY)
await sb.auth.signInWithPassword({ email, password })          // أو signInWithOAuth({ provider: 'google' })
const { data } = await sb.from('volunteers').select('id, full_name_ar, status').limit(20)
const me = await sb.rpc('my_context')
const st = await sb.schema('students').from('students').select('*')
```

## 1) الدخول (Auth)

| Endpoint | الاستخدام |
| --- | --- |
| `POST /auth/v1/token?grant_type=password` | دخول بإيميل وكلمة سر (المتطوع، أو الأسرة بـ `<موبايل أو رقم قومي>@family.droos`) |
| `GET /auth/v1/authorize?provider=google` | دخول بجوجل |
| `POST /auth/v1/token?grant_type=refresh_token` | تجديد التوكن |
| `GET /auth/v1/user` / `POST /auth/v1/logout` | مين داخل / خروج |
| `POST /auth/v1/recover` | نسيت كلمة السر |

## 2) Edge Functions — `POST /functions/v1/<name>`

| Function | Body | مين |
| --- | --- | --- |
| `account` | `{action:'first_password', email, national_id, phone, password}` | أي حد: متطوع يعمل كلمة سر أول مرة (5 محاولات غلط في الساعة) |
| `account` | `{action:'set_password', volunteer_id, password}` + JWT | hr.edit أو roles.manage: كلمة سر مؤقتة |
| `account` | `{action:'family_password', kind:'guardian'\|'student', login, national_id?, phone?, password}` | أي حد: ولي أمر أو طالب يعمل كلمة سر |
| `account` | `{action:'family_set_password', kind, student_id, password}` + JWT | students.accounts |
| `backup` | header `x-backup-token` | سكريبت النسخ الاحتياطي بس |
| `send-push` | header `x-push-secret` | الداتابيز بس (إشعارات الموبايل) |

## 3) الجداول — REST `/rest/v1/<table>`

`GET` (select بفلاتر زي `?status=eq.مسئول&select=id,full_name_ar`)، و`POST` (إضافة)، و`PATCH` (تعديل بفلتر)، و`DELETE`. كل جدول عليه RLS: اللي بيرجع أو بيتعدل على قد صلاحية اللي داخل.


### المتطوعين — schema `public`

| الجدول | فيه إيه |
| --- | --- |
| `activity_rules` | قواعد النشاط |
| `app_settings` | إعدادات |
| `audit_log` | السجل |
| `camp_registrations` | التسجيل في الكامبات |
| `camps` | الكامبات |
| `certificate_requests` | طلبات الشهادات |
| `class_absences` | اعتذارات الحصص |
| `committee_leaders` | ليدرز اللجان |
| `group_activities` | نشاط جماعي |
| `lookups` | القوائم |
| `mail_items` | إيميلات الإدارة |
| `mail_log` | سجل الإيميلات |
| `mail_settings` | إعدادات الإيميلات |
| `meeting_photos` | صور الاجتماعات |
| `meetings` | الاجتماعات |
| `notifications` | الإشعارات |
| `participations` | المتابعة اليومية (المشاركات) |
| `profile_requests` | طلبات تعديل البيانات |
| `push_subscriptions` | اشتراكات الإشعارات |
| `recruit_log` | سجل الجداد |
| `registration_requests` | تقديمات /join |
| `roles` | الصلاحيات |
| `rule_answers` | ردود القواعد |
| `rules_acceptances` | الموافقة على القواعد |
| `schedule_slots` | الحصص الأسبوعية |
| `staff_roles` | صلاحيات الأشخاص |
| `stage_done` | المراحل اللي خلصت |
| `stages` | مراحل التطوع |
| `tshirt_requests` | التيشيرتات |
| `volunteer_feedback` | فيد باك المتطوعين |
| `volunteer_hr` | بيانات المقابلة والقبول |
| `volunteer_private` | الرقم القومي |
| `volunteers` | المتطوعين |
| `audit_log_read` | View: السجل بالأسماء |
| `inactive_volunteers` | View: المتوقفين |
| `monthly_participation` | View: المشاركات بالشهر |
| `volunteer_directory` | View: دليل المتطوعين |
| `volunteer_hr_read` | View: بيانات المقابلة |
| `volunteer_stats` | View: إحصائيات المتطوع |

### الطلاب — schema `students` (مع Accept-Profile: students)

| الجدول | فيه إيه |
| --- | --- |
| `accounts` | حسابات الأسر |
| `announcements` | إعلانات |
| `applications` | التقديم والقبول |
| `attendance` | الحضور |
| `attendance_marks` | علامات الحضور |
| `audiences` | لمين الحصة |
| `care_notes` | ملاحظات التنظيم |
| `change_requests` | طلبات تعديل من الأسرة |
| `class_sessions` | الحصص بالتاريخ |
| `dismissal_requests` | طلبات الفصل |
| `enrollments` | القيد في الترم |
| `exam_results` | الدرجات |
| `family_finance` | الدخل والدعم |
| `feedback` | فيد باك الطلاب |
| `flags` | استدعاء ولي الأمر |
| `grades` | السنين الدراسية |
| `group_members` | أعضاء المجموعات |
| `groups` | المجموعات |
| `guardians` | أولياء الأمور |
| `leaves` | الإجازات |
| `notes` | ملاحظات |
| `org_info` | بيانات الجمعية |
| `phones` | التليفونات |
| `rule_answers` | ردود القواعد |
| `rules` | قواعد الطلاب |
| `schedule_pauses` | الإيقافات |
| `settings` | حدود الغياب |
| `slot_requests` | طلبات المدرسين (تأجيل/إيقاف) |
| `student_private` | الرقم القومي للطالب |
| `students` | الطلاب |
| `terms` | الترمات |
| `whatsapp_groups` | جروبات الواتساب |

## 4) الدوال (RPC) — `POST /rest/v1/rpc/<name>`

الـ body هو الـ arguments بأساميها JSON، مثلاً `{"p_camp": "<uuid>"}`. كل دالة بتتأكد من الصلاحية جواها. «(داخلي)» = مش متاحة من بره، بيستخدمها السيستم بس.


### المتطوعين — `public`

| الدالة | الـ arguments | بترجع | فيه إيه | من غير دخول |
| --- | --- | --- | --- | --- |
| `accept_rules` | `—` | `void` | المتطوع يوافق على قواعد النشاط كلها |  |
| `accept_volunteer` | `p_volunteer uuid` | `void` | قبول متطوع بعد فترة الاختبار (ليدر/HR) |  |
| `account_check` | `p_email text, p_nid text, p_phone text` | `jsonb` | (داخلي للـ Edge Function account) |  |
| `account_target` | `p_caller text, p_volunteer uuid` | `jsonb` | (داخلي للـ Edge Function account) |  |
| `answer_rules` | `p jsonb` | `boolean` | رد على قواعد النشاط بند بند (موافقة/تعليق) |  |
| `audit_actors` | `—` | `TABLE(actor_email text, actor_name text)` | الأشخاص اللي ليهم حركات في السجل |  |
| `audit_feed` | `p_tables text[], p_actor text, p_offset integer, p_limit integer` | `TABLE(id bigint, at timestamp with time zone, actor_email…` | السجل صفحة صفحة (offset/limit) مع فلتر بالجداول والشخص |  |
| `backup_linked` | `—` | `boolean` | هل النسخ الاحتياطي متربط |  |
| `camp_seats` | `p_camp uuid` | `TABLE(confirmed integer, waitlist integer)` | عدد المؤكدين والانتظار في كامب |  |
| `camp_stats` | `—` | `TABLE(camp_id uuid, kind text, camp_date date, title text…` | إحصائية كل الكامبات |  |
| `cancel_camp` | `p_camp uuid, p_volunteer uuid` | `void` | إلغاء تسجيل في كامب |  |
| `delete_lookup` | `p_id bigint, p_replace_with text` | `jsonb` | مسح قيمة من قايمة (وتبديلها بقيمة تانية) |  |
| `export_backup` | `—` | `jsonb` | كل الداتا JSON (backup.manage) |  |
| `feedback_due` | `—` | `TABLE(kind text, id uuid, name text, last_on date)` | اللي مخدوش فيد باك من 3 شهور (متطوعين وطلاب) |  |
| `interviewers` | `—` | `TABLE(id uuid, full_name_ar text)` | المتطوعين اللي ينفع يعملوا مقابلات |  |
| `join_activity` | `p jsonb` | `text` | فورم التقديم /join (من غير دخول) | ✓ |
| `join_form` | `—` | `jsonb` | إعدادات فورم /join (من غير دخول) | ✓ |
| `journey_problems` | `—` | `TABLE(id uuid, code text, full_name_ar text, status text,…` | متطوعين حالتهم مش متماشية مع رحلتهم |  |
| `lookup_usage` | `p_id bigint` | `integer` | قيمة القايمة مستخدمة في كام سجل |  |
| `mail_access_rows` | `p_ids uuid[]` | `TABLE(code text, name text, phone text, committee text)` | بيانات إيميلات الأكسس |  |
| `mail_followup_batch` | `—` | `jsonb` | دفعة إيميل المتابعة اليومية |  |
| `mail_followup_edits` | `—` | `jsonb` | تعديلات المتابعة لإيميل آخر اليوم |  |
| `mail_mark_sent` | `p_kind text, p_ids uuid[], p_subject text, p_ok boolean, p_error text, p_body text` | `void` | تسجيل إن إيميل اتبعت |  |
| `my_camps` | `—` | `TABLE(id uuid, kind text, title text, camp_date date, end…` | كامبات المتطوع وحالته فيها |  |
| `my_context` | `—` | `jsonb` | مين أنا: المتطوع، الصلاحيات، الوظيفة، حساب أسرة | ✓ |
| `my_whatsapp_groups` | `—` | `TABLE(kind text, name text, link text)` | جروبات الواتساب بتاعتي |  |
| `participation_summary` | `p_volunteer_id uuid` | `jsonb` | ملخص مشاركات متطوع (للشهادة) |  |
| `push_setup` | `—` | `bigint` | تجهيز مفاتيح الإشعارات |  |
| `recruit_call` | `p_volunteer uuid, p_outcome text, p_scheduled_at timestamp with time zone, p_notes text` | `void` | تسجيل مكالمة لمتقدم |  |
| `recruit_interview` | `p_volunteer uuid, p_result text, p_date date, p_interviewer uuid, p_notes text` | `void` | نتيجة انترفيو |  |
| `recruit_reopen` | `p_volunteer uuid, p_notes text` | `void` | فتح متقدم مقفول تاني |  |
| `register_activity` | `p_activity jsonb, p_volunteer_ids uuid[]` | `jsonb` | تسجيل مشاركة لمتطوع أو أكتر (attendance.register) |  |
| `register_camp` | `p_camp uuid, p_volunteer uuid` | `text` | تسجيل في كامب (بيقفل يوم الميعاد) |  |
| `registration_requests_list` | `p_status text` | `TABLE(id uuid, created_at timestamp with time zone, volun…` | طلبات التسجيل/التعديل من /join |  |
| `remind_camp` | `p_camp uuid` | `integer` | تذكير اللي مسجلين في كامب |  |
| `rename_lookup` | `p_id bigint, p_value text, p_update_data boolean` | `jsonb` | تغيير اسم قيمة في قايمة (ومعاها الداتا) |  |
| `report_eval` | `p_month date` | `TABLE(day date, classes integer, foundation integer, cont…` | شيت التقييم الفني لشهر |  |
| `report_followup_days` | `p_from date, p_to date` | `TABLE(volunteer_id uuid, day date, code integer)` | أيام المتابعة لكل متطوع في فترة |  |
| `report_meetings` | `p_month date` | `TABLE(n bigint, meeting_date date, committee text, head t…` | شيت الاجتماعات لشهر |  |
| `request_absence` | `p_slot uuid, p_date date, p_reason text` | `void` | المدرس يعتذر عن حصة |  |
| `restore_backup` | `p jsonb` | `jsonb` | استرجاع نسخة (backup.manage) |  |
| `review_absence` | `p_id uuid, p_approve boolean` | `void` | الموافقة/الرفض على اعتذار حصة |  |
| `review_national_id` | `p_volunteer_id uuid, p_approve boolean` | `void` | الموافقة على تعديل رقم قومي |  |
| `review_profile_request` | `p_id uuid, p_approve boolean, p_note text` | `void` | الموافقة على طلب تعديل بيانات |  |
| `review_registration` | `p_id uuid, p_approve boolean, p_reopen boolean` | `void` | الموافقة على تقديم/تعديل من /join |  |
| `rules_report` | `—` | `TABLE(rule_id uuid, agreed integer, pending integer, comm…` | مين وافق على القواعد ومين لأ |  |
| `save_meeting` | `p jsonb, p_attendees uuid[]` | `uuid` | حفظ اجتماع وحاضرينه |  |
| `save_rules` | `p jsonb` | `integer` | حفظ قواعد النشاط |  |
| `set_backup_link` | `p_hash text` | `void` | ربط سكريبت النسخ الاحتياطي (hash التوكن) |  |
| `set_camp_attendance` | `p_camp uuid, p_volunteer uuid, p_attended boolean` | `void` | تأكيد حضور كامب (HR / camps.manage) |  |
| `set_joined_group` | `p_joined boolean` | `void` | المتطوع يعلّم إنه دخل الجروب |  |
| `set_photo` | `p_volunteer uuid, p_path text` | `void` | تحديد صورة متطوع |  |
| `submit_profile_request` | `p_changes jsonb, p_photo text` | `uuid` | المتطوع يطلب تعديل بياناته/صورته |  |
| `team_group_link` | `—` | `text` | لينك جروب فريق العمل |  |
| `test_overdue` | `—` | `TABLE(id uuid, code text, full_name_ar text, committee te…` | اللي عدّوا 3 شهور اختبار |  |
| `top_participants` | `p_from date, p_to date, p_committee text, p_event text, p_limit integer, p_order text` | `TABLE(volunteer_id uuid, code text, full_name_ar text, ma…` | الأكتر مشاركة بفلاتر |  |
| `volunteer_form` | `p_volunteer uuid` | `jsonb` | بيانات استمارة التطوع للطباعة |  |
| `volunteer_stages` | `p_volunteer uuid` | `TABLE(key text, name text, description text, source text,…` | مراحل التطوع لمتطوع |  |

### الطلاب — `students` (مع Content-Profile: students)

| الدالة | الـ arguments | بترجع | فيه إيه | من غير دخول |
| --- | --- | --- | --- | --- |
| `absences` | `p_student uuid, p_term uuid` | `integer` | عدد غياب طالب في ترم |  |
| `alert_expiring_ids` | `—` | `integer` | (داخلي، job) تنبيه البطايق |  |
| `answer_rules` | `p jsonb` | `boolean` | رد على قواعد النشاط بند بند (موافقة/تعليق) |  |
| `can_see` | `p_student uuid` | `boolean` | المستخدم يقدر يشوف الطالب ده؟ |  |
| `cancel_unstaffed` | `p_date date` | `integer` | (داخلي، job) إلغاء الحصص اللي ملهاش مدرس |  |
| `care_notes_for` | `p_students uuid[]` | `TABLE(student_id uuid, body text)` | ملاحظات التنظيم لطلاب |  |
| `class_student_ids` | `p_slot uuid, p_session uuid` | `SETOF uuid` | طلاب حصة |  |
| `current_guardians` | `—` | `TABLE(guardian_id uuid)` | (داخلي) |  |
| `current_term` | `—` | `uuid` | الترم الحالي |  |
| `digits` | `t text` | `text` | (أداة) يسيب الأرقام بس |  |
| `ensure_sessions` | `p_from date, p_to date` | `integer` | إنشاء الحصص بالتاريخ من الجدول لفترة |  |
| `expiring_ids` | `p_within integer` | `TABLE(student_id uuid, student_name text, who text, perso…` | بطايق ولي الأمر/الأم اللي قربت تخلص |  |
| `family_check` | `p_kind text, p_login text, p_nid text, p_phone text` | `jsonb` | (داخلي للـ Edge Function account) |  |
| `family_emails` | `p_students uuid[], p_only_guardian boolean` | `extensions.citext[]` | (داخلي) إيميلات الأسرة |  |
| `family_home` | `—` | `jsonb` | كل اللي صفحة الأسرة محتاجاه |  |
| `family_link` | `p_user uuid, p_kind text, p_id uuid, p_login_email text, p_by text` | `void` | (داخلي) |  |
| `family_student_ids` | `—` | `uuid[]` | طلاب الأسرة اللي داخلة |  |
| `family_target` | `p_caller text, p_kind text, p_student uuid` | `jsonb` | (داخلي) |  |
| `guardian_by_national_id` | `p_nid text` | `TABLE(id uuid, full_name text, relation text, children te…` | ولي أمر بالرقم القومي (students.edit) |  |
| `import_sheet` | `p jsonb, p_apply boolean` | `jsonb` | رفع شيت الطلاب (معاينة أو تطبيق) والتقرير |  |
| `is_my_session` | `p_session uuid` | `boolean` | الحصة دي بتاعتي؟ |  |
| `is_paused` | `p_slot uuid, p_grade text, d date` | `boolean` | (داخلي) الحصة موقوفة في اليوم ده؟ |  |
| `mark_rules_paper` | `p_student uuid` | `boolean` | موافقة القواعد على ورق |  |
| `my_slot_ids` | `—` | `uuid[]` | حصصي الأسبوعية |  |
| `norm_grade` | `g text` | `text` | (أداة) توحيد اسم السنة |  |
| `norm_name` | `t text` | `text` | (أداة) توحيد الأسماء |  |
| `notify_family` | `p_students uuid[], p_title text, p_body text, p_only_guardian boolean` | `void` | (داخلي) إشعار للأسرة |  |
| `rules_done` | `p_guardian uuid` | `boolean` | ولي الأمر وافق على كل القواعد؟ |  |
| `rules_report` | `—` | `TABLE(rule_id uuid, agreed integer, pending integer, comm…` | مين وافق على القواعد ومين لأ |  |
| `rules_status` | `p_students uuid[]` | `TABLE(student_id uuid, done boolean, on_paper boolean, ha…` | حالة القواعد لطلاب |  |
| `save_rules` | `p jsonb` | `integer` | حفظ قواعد النشاط |  |
| `session_for` | `p_slot uuid, p_date date` | `uuid` | (داخلي) حصة بالتاريخ لحصة أسبوعية |  |
| `session_roster` | `p_session uuid` | `TABLE(student_id uuid, full_name text, grade text, mark t…` | قايمة الطلاب في حصة مع العلامة المقترحة |  |
| `set_substitute` | `p_session uuid, p_volunteer uuid` | `void` | مدرس بديل لحصة |  |
| `student_by_national_id` | `p_nid text` | `TABLE(id uuid, full_name text)` | طالب بالرقم القومي (students.edit) |  |
| `sync_participation` | `p_session uuid` | `void` | (داخلي) تسجيل المدرس في المتابعة من الحضور |  |
| `taught_student_ids` | `—` | `uuid[]` | الطلاب اللي بدرّسلهم |  |
| `weekday_ar` | `d date` | `weekday_ar` | (أداة) اسم اليوم |  |
| `whatsapp_for` | `p_students uuid[]` | `TABLE(student_id uuid, name text, link text, target text)` | جروبات واتساب لطلاب |  |
| `whatsapp_for_slot` | `p_slot uuid` | `TABLE(name text, link text, target text)` | جروبات واتساب حصة |  |

## 5) التخزين (Storage) — `/storage/v1/object/<bucket>/<path>`

| Bucket | فيه | الحد |
| --- | --- | --- |
| `photos` | صور المتطوعين | 3 MB، jpg/png/webp، خاص |
| `id-cards` | صور البطايق (وش وضهر) | 5 MB، خاص |
| `activity-photos` | صور الاجتماعات والأنشطة | 8 MB، خاص |

كلهم خاصين: الصور بتتقرا بـ signed URL (`createSignedUrl`) على قد صلاحية اللي داخل.

## 6) Realtime

`supabase.channel(...).on('postgres_changes', { schema: 'public', table: 'notifications' }, ...)` بيوصّل الإشعارات لحظتها، وأي جدول تاني بنفس الطريقة (RLS بتسري برضه).

## 7) اللي بيشتغل لوحده (pg_cron، بتوقيت UTC)

| Job | الميعاد | بيعمل |
| --- | --- | --- |
| `students-sessions` | 04:15 يومياً | الحصص بالتاريخ من الجدول |
| `students-id-expiry` | 05:30 يومياً | تنبيه البطايق |
| `birthday-greetings` | 06:00 يومياً | تهنئة أعياد الميلاد |
| `committee-test-alert` | 06:00 يومياً | اختبار اللجنة بعد 3 شهور |
| `daily-status-rules` | 07:00 يومياً | الحالات (خارج المتابعة بعد 3 شهور) |
| `monthly-summary` | أول كل شهر 07:00 | ملخص الشهر |
| `class-reminder-night` | 18:00 يومياً | تذكير حصص بكرة |
| `class-reminder-soon` | كل ربع ساعة | تذكير قبل الحصة بساعتين |

