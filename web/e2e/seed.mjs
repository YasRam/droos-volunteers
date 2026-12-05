// Test data for the end-to-end run on the local Supabase (CI only): an admin who signs in with
// a password, a current term, a few volunteers, a student and a weekly class.
import { createClient } from '@supabase/supabase-js'

const url = process.env.API_URL
const key = process.env.SERVICE_ROLE_KEY
if (!url || !key) throw new Error('API_URL / SERVICE_ROLE_KEY missing')
const sb = createClient(url, key, { auth: { persistSession: false } })
const st = sb.schema('students')
const must = (r, what) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`)
  return r.data
}

export const ADMIN = { email: 'admin@e2e.test', password: 'e2e-admin-password' }

const u = await sb.auth.admin.createUser({ email: ADMIN.email, password: ADMIN.password, email_confirm: true })
if (u.error && !/already/i.test(u.error.message)) throw u.error
must(await sb.from('staff_roles').upsert({ email: ADMIN.email, full_name: 'أدمن الاختبار', role: 'admin' }), 'staff')

const today = new Date()
const iso = (d) => d.toISOString().slice(0, 10)
must(await st.from('terms').insert({ name: 'ترم الاختبار', starts_on: iso(new Date(today.getTime() - 30 * 864e5)), ends_on: iso(new Date(today.getTime() + 90 * 864e5)), is_current: true }), 'term')

for (const [name, lookup] of [['الحدث', ['تدريس', 'تحضير محتوى', 'اجتماع']], ['اللجنة', ['تدريس', 'HR']]]) {
  for (const value of lookup) await sb.from('lookups').insert({ list: name, value, form: name === 'الحدث' && value !== 'اجتماع' ? 'teaching' : null, with_content: value === 'تدريس' })
}

const vols = must(
  await sb.from('volunteers').insert([
    { full_name_ar: 'سارة محمد علي حسن', phone: '01000000001', email: 'sara@e2e.test', main_committee: 'تدريس', status: 'تحت المتابعة', registered_at: new Date().toISOString() },
    { full_name_ar: 'محمود أحمد سعيد علي', phone: '01000000002', email: 'mahmoud@e2e.test', main_committee: 'HR', status: 'مسئول', registered_at: new Date().toISOString() },
  ]).select('id, full_name_ar'),
  'volunteers',
)
// a real-sized history (prod has 13k participations): pages and the backup must cope with it
for (let b = 0; b < 15; b++) {
  const rows = Array.from({ length: 1000 }, (_, k) => {
    const i = b * 1000 + k
    return { volunteer_id: vols[1].id, activity_date: iso(new Date(today.getTime() - (1 + (i % 1500)) * 864e5)), event: 'تدريس', subject: 'مادة ' + Math.floor(i / 1500), grade: '3 ب', beneficiaries: 5, status: 'accepted' }
  })
  must(await sb.from('participations').insert(rows), 'bulk participations ' + b)
}
must(await sb.from('participations').insert({ volunteer_id: vols[0].id, activity_date: iso(today), event: 'تدريس', subject: 'علوم', grade: '3 ب', beneficiaries: 12, status: 'accepted' }), 'participation')

const g = must(await st.from('guardians').insert({ full_name: 'ولي أمر الاختبار', relation: 'الأب', phone: '01000000009' }).select('id').single(), 'guardian')
const s = must(await st.from('students').insert({ full_name: 'طالب الاختبار الأول', gender: 'ذكر', guardian_id: g.id }).select('id').single(), 'student')
const term = must(await st.from('terms').select('id').eq('is_current', true).single(), 'current term')
must(await st.from('enrollments').insert({ student_id: s.id, term_id: term.id, grade: '3 ب', status: 'نشط' }), 'enrollment')
console.log('seeded', { volunteers: vols.length })
