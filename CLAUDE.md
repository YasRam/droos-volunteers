# CLAUDE.md — اقرا ده الأول (ملخص المشروع لأي جلسة جديدة)

آخر تحديث: 4 ديسمبر 2026. الملف ده بيغني عن قراية الشات القديم. حدّثه بعد أي تغيير مهم.

## المشروع
سيستم مجاني لـ«نشاط دروس التقوية – فرع إسكندرية» (جمعية رسالة، بالإنجليزي "Droos Taquia"): المتطوعين، المتابعة اليومية، الحصص، الطلاب وأسرهم. PWA عربي RTL.
- الموقع: https://yasram.github.io/droos-volunteers/ (بينزل لوحده مع كل push على main بـ `.github/workflows/pages.yml`)
- الكود: github.com/YasRam/droos-volunteers (فرع main)
- Supabase: مشروع `zgutcilpeoiagcffgghd` (منظمة Droos Mng، ملك droosmng@gmail.com). المشروع القديم `vxeseshwjcnenddhiuby` اتمسح 12 ديسمبر 2026 واتعمل الجديد 13 ديسمبر ورجعت الداتا من نسخة درايف. y.r.a.elnobe اتشال من المنظمة (حد المشروعين المجانيين). إعدادات لازمة في أي مشروع جديد: Data API ← Exposed schemas فيها `students`؛ Auth ← Site URL و Redirect `https://yasram.github.io/droos-volunteers/**`؛ Google provider؛ edge functions (backup و account من غير Verify JWT).
- صاحب الشغل: ياسر (y.r.a.elnobe@gmail.com). **كلّمه بالعامية المصرية**، الكود والأسماء التقنية إنجليزي، والرد نقط قصيرة: اتعمل إيه وفين في الموقع.

## التوثيق (Claude artifacts — حدّثهم)
- شيت الطلبات: `81a85373-2041-46b0-86d2-4cca4a4d8616` (Sheets، node `9b728c9c-61be`). كل طلب برقم وحالة (خلص / مستنيك / لسه / اتغير). آخر رقم **#205**. ضيف الجديد بعده.
- دوك المواصفات: `7c7732fe-3096-497b-bdb4-ab43ac26f1c1` (في أوله «دليل السيستم»).
- دوك الخطة/الضعف والتحسينات: `855481b6-ba69-4cee-beaa-74ef9860b930`.
- خريطة الداتابيز: https://claude.ai/artifact/YDwJjpm9rfSSLqhZcXtWDr
- `docs/API.md`: كل الـ endpoints والـ RPCs.

## الستاك
- Supabase: Postgres + Auth + Storage + Edge Functions (`supabase/functions/`: account, backup, send-push) + pg_cron.
- web/: React 19 + Vite + TS + Tailwind v4 + TanStack Query (staleTime 120s) + sonner + lucide + exceljs.
  - `sdb()` = client للـ schema `students`. `toastError` من `@/lib/errors`. `Tabs` بياخد prop اسمها `tabs`. `Field` بيلف الـ input في `<label>` (الـ hint جزء من اسم الـ label).
- backup/apps-script: نسخ احتياطي على درايف + شيتات تقارير + إيميلات (setup و setupMail).

## الداتابيز
- **public:** volunteers, volunteer_hr, participations (المتابعة؛ التحضير مربوط بالحصة بـ `content_of`/`content_on`)، schedule_slots، meetings، camps + camp_registrations، volunteer_feedback، lookups (list/value/parent/form/with_content، unique (list,value,parent))، app_settings، audit_log، notifications، staff_roles، client_errors.
- **students:** students, guardians, phones, student_private, terms, enrollments, applications, class_sessions, attendance (+marks), groups, schedule_pauses, feedback, notes, accounts, org_info.
- **app:** دوال security definer: `has_perm(text)`, `my_volunteer_id()`, `is_internal()` + `begin_internal()/end_internal()` (أي أوتوماتيك يتلف فيهم)، `today()`, `notify`, `leads`, `my_committees`, `pre_request` (PostgREST hook، بيشتغل كـ anon كمان — anon محتاج usage على schema app).
- Grants: migration 45 قفل execute عن anon/public على كل الدوال؛ المفتوح لـ anon: join_form, join_activity, my_context, report_error.
- آخر migration: `20261208000064_certificate_mail.sql` (شهادة التطوع: «موافقة» وبعدين «ابعتها للإدارة» من السكريبت: رد على إيميل بالعنوان، ولو ملقاهوش إيميل جديد — الإيميلات التانية لازم تلاقي العنوان). 63: report_column للأحداث. قبلها `20261207000060_family_preview.sql` (معاينة صفحة الأسرة: family_preview + family_home_data). الجديدة رقمها 63. (62: volunteers.add و students.add منفصلين عن التعديل، set_new_volunteer_national_id؛ 61: mail_settings.access_ids قايمة الأكسس محفوظة) قبلها: 59 (59: volunteers/students/meetings.delete منفصلة عن التعديل، الرقم القومي مع volunteers.view_all/edit في app.has_perm، بيانات المقابلة مع البيانات وملاحظات HR بس مخفية، meetings.own + app.can_meet، الشهادة لازم الجهة)

## طريقة الشغل
1. تغيير الداتابيز = migration جديدة في `supabase/migrations/`.
2. اختبار SQL في `tests/NN_*_test.sql`:
   `sudo service postgresql start && DB=bk bash tests/run_local.sh tests/<file>.sql`
3. الواجهة: `cd web && npx tsc -b && npx vite build`.
4. commit + push على main. CI (`tests.yml`) فيه 3 jobs: database (كل tests/[1-9]*_test.sql)، site (tsc+build)، e2e (supabase start محلي + `web/e2e/seed.mjs` + Playwright: 28 صفحة + flows: متطوع جديد، قيمة في القوائم، طالب جديد كامل، المتابعة، صفحة الجمعية). تتبع: `gh api "repos/YasRam/droos-volunteers/actions/workflows/tests.yml/runs?per_page=1"` (gh GraphQL مش شغال، استخدم REST). artifacts بتاعة CI مش بتنزل من هنا (proxy).
5. تطبيق الـ migration على prod: المتصفح المدمج، تاب Supabase SQL editor. هات raw الملف بالـ commit hash وحطه بـ `monaco.editor.getEditors()[0].getModel().setValue(...)` (مش getModels)، Run، وافق على «Run query»، واقرا النتيجة (`select json_build_object(...)::text` + innerText). لو الشاشة ضيقة resize 1400x900.

## ممنوعات (ثابتة)
- متطلبش ولا تستقبل باسورد الداتابيز.
- متكتبش أسرار (OAuth secret، API keys، tokens، كود ربط الباك أب) في أي خانة — ياسر بيلصقها.
- متدّيش أدوار بـ SQL — من صفحة «الصلاحيات».
- موافقات جوجل (OAuth consent، agreements) لياسر.
- الداتا الشخصية (`data/seed_data.sql`, `data/parts`, `data/source`) متترفعش ومتتبعتش.

## قواعد البيزنس اللي اتطلبت (مختصر)
- **الأدوار:** أدمن، ليدر نشاط، HR، ليدر لجنة (لجنته بس)، تنظيم (يسجل ويوافق الحضور)، متطوع (بياناته + تسجيل حضوره آخر 6 أيام + طلب تعديل).
- **القوائم:** تتعدل وتتخفي؛ المسح بيسأل يبدل بإيه (من القيم المش مرتبطة)؛ نوع الحدث ممكن يبقى تبع أكتر من حدث، وإعادة التسمية بتغيره تحت كل الأحداث؛ الحدث بيتحدد له تحضير محتوى (`with_content`) من الإعدادات.
- **المتابعة:** المقابلة نوعها «مقابلة جديدة» والاسم في الملاحظات؛ الاجتماع اللجنة تتكتب في الملاحظات؛ تحضير المحتوى مربوط بالحصة، بيتعمل ويتمسح معاها، وبيتكتب لوحده في المتابعة.
- **الحصص:** أنواع: تدريس/تأسيس/كورس/امتحان/ورشة/ندوة — النوع بيتسجل للمدرس في المتابعة؛ الورشة والندوة فيهم عدد أولياء الأمور؛ اعتذار/تأجيل/إيقاف؛ إيقافات للكل أو سنة أو مجموعة أو حصة؛ أكتر من مدرس.
- **الكامبات:** ميني كامب ← كامب ← حفلة تخرج؛ التسجيل يقفل يوم الميعاد؛ HR (أو camps.manage) بيأكد الحضور؛ مش في المتابعة اليومية.
- **الأسرة:** اسم الأب بيتملى من اسم الطالب من غير اسمه الأول (الاسم المركب «عبد الله»/«منة الله» اسم واحد)؛ الأب والأم وولي الأمر رباعي؛ عدد أفراد البيت بالإيد (للمساعدات)؛ إخوات الطالب في ملفه (نفس ولي الأمر أو رقم قومي لأب/أم مشترك)؛ ولي الأمر بيشوف كل ولاده حتى المتسجلين باسم الطرف التاني؛ تقرير أولياء الأمور وعدد أبنائهم في إحصائيات الطلاب. رفع شيت الطلاب تاب «طلاب» جنب باقي الرفع في الإعدادات ← البيانات.
- **الترمات:** كل ترم بيتحسب لوحده (الغياب بمواعيد الترم)؛ الترم الحالي يتغير أي وقت؛ «انقل الطلاب» (نشط/تحذير، نفس السنة أو اللي بعدها)؛ البلاك ليست في ترم قبل كده بتمنع القيد والقبول لحد ما تتشال. تنزيل Excel الطلاب في الإعدادات ← البيانات (data.export + students.view_all). فلتر بأي عمود (`components/ColumnFilters.tsx`) في المتطوعين والطلاب والمتابعة. PostgREST بيرجع 1000 صف بالكتير: أي query ممكن تعدّي ده لازم تتقسم.
- **الطلاب:** غياب 3 = تحذير، والحد في الإعدادات = طلب فصل؛ أعياد الميلاد بالشهر في الإحصائيات؛ البطايق اللي قربت تخلص في الإحصائيات؛ قواعد الطلاب في الإعدادات (مفيش تاب لوحده)؛ استمارة طباعة؛ تنزيل Excel؛ صفحة الجمعية للأسرة.
- **الرفع (Excel):** المتابعة بتتربط بالمتطوع بالكود أو بالاسم (لو الكود فاضي). يراجع العناوين، وبعدين `checkImport` (importer.ts) بيراجع الشيت كله قبل الإضافة: مكرر جوه الملف، موجود في الموقع (هيتخطّى)، رقم قومي غلط (`nidProblem`)، أسامي مش متطوعين، قيم مش في القوائم، تواريخ لسه مجتش؛ ويطلع ملف بالمشاكل قبل وبعد الإضافة. الرفع: متطوعين، متابعة يومية، طلاب، حضور حصص.
- **الإعدادات ← البيانات:** كل تاب (متطوعين، متابعة، اجتماعات، كامبات، طلاب) فيه 3 زراير: البيانات القديمة (بأعمدة النموذج، `exportKind`)، رفع جديد (بيفتح الرفع)، النموذج. النسخ الاحتياطي: زرار «افتح فولدر النسخ» (بحث درايف على اسم الفولدر في droosmng) و«تغيير الربط» بيفتح كارت الربط.
- **الاسترجاع (66):** على أجزاء: `restore_begin` (بيفضّي الجداول ويسجّل اللي بدأ في `app.restore_session` عشان يكمّل ساعتين حتى لو staff_roles اتفضت) ← `restore_part` لكل جدول 1000 صف ← `restore_finish`. الملف ينفع .json.gz أو .xlsx (`lib/backupXlsx.ts`: شيت لكل جدول + `_info`). زرار «نسخة Excel».
- **النسخ الاحتياطي:** التنزيل من الموقع بيقرا الجداول صفحة صفحة (`backup_table_names` + `export_backup_part`) لأن export_backup الواحدة كانت بتخنق الداتابيز المجانية. درايف: كل جمعة 3 الفجر، آخر 3 نسخ بس (Code.gs اتغير: ياسر لازم يحدّث السكريبت ويشغّل setup). e2e فيه 15 ألف مشاركة + تنزيل واسترجاع كامل (project «backup» بيشتغل بعد الباقي).
- **القوائم:** كل القوايم بتظهر حتى الفاضية (`DEFAULT_ORDER` في Admin.tsx)، ترتيب القوايم نفسها في app_settings `lists_order`، القيم بتتسحب بالماوس، و«نوع الحدث» ليه عرض متقسم على الأحداث. migration 52 رجّع اللجان والسنين والأماكن والحالات بعد المسح.
- **أوتوماتيك:** تهنئة أعياد ميلاد 8 الصبح، خروج بعد 3 شهور من غير مشاركة، اختبار لجنة بعد 3 شهور، تذكير الحصص، تنبيه البطايق، باك أب أسبوعي، تنضيف client_errors بعد 30 يوم، keepalive يومي.
- **الفيد باك:** كل 3 شهور، المتطوع مبيشوفش بتاعه، قايمة «محتاجين فيد باك» في الإحصائيات.
- **الإدارة:** الإدارة بتبعت إيميل شهري، والرد (reply-all) فيه الناس اللي ليها دخول، التطورات، الطلبات، والمتابعات الجديدة. droosmng هو حساب المراسلة.
- الحساب activitydroos@gmail.com صلاحية تنظيم بس، ومش متفعّل.

## الحالة دلوقتي (4 ديسمبر 2026)
- **البيانات اتمسحت** بطلب ياسر (`scripts/reset_to_fresh_2026-12-04.sql`) عشان نرفع من جديد على نضافة. نسخة كاملة في schema `backup_20261204` (74 جدول، 834 متطوع، وجدول auth_users). متمسحهاش غير لما ياسر يقول.
- اللي فاضل: حسابين أدمن (droosmng و y.r.a.elnobe) + defaults أول تشغيل (lookups 27، roles 7، stages 11، rules 12 ...).
- التجربة مع الناس (pilot) من 5 ديسمبر، أقل من 20 مستخدم يوميًا (free tier كفاية). باك أب كل 5 أيام كفاية.
- CI أخضر بالكامل.

## مستني من ياسر
- كود ربط الباك أب (من سكريبت setup) يتلصق في الإعدادات ← البيانات والنسخ الاحتياطية (`backup_config.token_hash` لسه null).
- تفعيل الإيميلات + إيميل الإدارة من «إيميلات الإدارة» (`mail_settings.enabled=false`).
- إضافة شيماء عاشور (كانت مكان علا رمضان) كمتطوعة + دورها من «الصلاحيات».
- قرار التشفير (Post-Quantum): اتفقنا نأجله لبعد أسبوع من التجربة.

## الخطوة الجاية: إدخال البيانات بالترتيب
1. القوائم (الأحداث وأنواعها + with_content، اللجان، المواد، السنين — بنفس الكتابة اللي في الشيتات).
2. الهيكل والصلاحيات. 3. صفحة الجمعية، الجروبات، القواعد، المراحل. 4. الترم (القبول ← ترم جديد).
5. الرفع: متطوعين ← متابعة يومية ← طلاب ← حصص/حضور (صلّح ملف المشاكل قبل اللي بعده).
6. الجدول الأسبوعي.
- عرضت أطلّع من `backup_20261204` ملفات Excel نظيفة على التمبلت + قايمة القيم المطلوبة في القوائم (مستني رده).

## لسه متعملش (بعد التجربة)
دومين خاص (اسم النشاط في شاشة جوجل)، نسخ dev/staging كـ branches بس (main, dev, staging, VOLUNTEER, students)، التشفير، تصليح سكريبت الاستمارة القديم، e2e على مقاس موبايل وflows أكتر (تسجيل حضور، ترم، حضور حصة، كامب).
