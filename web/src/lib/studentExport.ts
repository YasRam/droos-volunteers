// Download the students of a term and their attendance as one Excel workbook, in the same
// layout as the upload sheet (studentSheet.ts): it can be edited and uploaded back.
import { supabase } from './supabase'
import { sdb, type Term } from './students'

async function pages<T>(q: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from, from + 999)
    if (error) throw error
    out.push(...(data as T[]))
    if ((data as T[]).length < 1000) return out
  }
}

type Row = Record<string, unknown>
const d = (s: unknown) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10).split('-').reverse().join('/') : s ?? '')

export async function downloadStudents(term: Term, grade?: string) {
  const ExcelJS = (await import('exceljs')).default
  const enr = await pages<Row>((a, b) => {
    let q = sdb().from('enrollments').select('student_id, grade, status').eq('term_id', term.id)
    if (grade) q = q.eq('grade', grade)
    return q.order('grade').range(a, b)
  })
  const ids = enr.map((e) => e.student_id as string)
  const chunk = <T,>(xs: T[], n = 120) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n))
  const fetchIn = async (table: string, cols: string, key = 'student_id') =>
    (await Promise.all(chunk(ids).map((c) => pages<Row>((a, b) => sdb().from(table).select(cols).in(key, c).range(a, b))))).flat()
  const [students, priv, phones, apps] = await Promise.all([
    fetchIn('students', '*', 'id'),
    fetchIn('student_private', '*').catch(() => [] as Row[]), // only with the sensitive-data permission
    fetchIn('phones', 'student_id, number, label, sort_order'),
    fetchIn('applications', 'student_id, status, papers, term_id'),
  ])
  const guardianIds = [...new Set(students.map((s) => s.guardian_id).filter(Boolean))] as string[]
  const guardians = (await Promise.all(chunk(guardianIds).map((c) => pages<Row>((a, b) => sdb().from('guardians').select('id, full_name, national_id, id_valid_until, job, phone').in('id', c).range(a, b))))).flat()
  const byId = <T extends Row>(xs: T[], k = 'student_id') => new Map(xs.map((x) => [x[k] as string, x]))
  const S = byId(students, 'id'), P = byId(priv), G = byId(guardians, 'id')
  const A = byId(apps.filter((a) => a.term_id === term.id))
  const ph = new Map<string, string[]>()
  for (const p of [...phones].sort((a, b) => Number(a.sort_order) - Number(b.sort_order))) ph.set(p.student_id as string, [...(ph.get(p.student_id as string) ?? []), p.number as string])

  const wb = new ExcelJS.Workbook()
  const bold = { bold: true }
  const fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6F2F1' } } as const

  const head = ['طابع زمني', 'اسم الطالب', 'النوع', 'الرقم القومى للطالب', 'المرحلة الدراسية', 'حاله الطالب', 'اسم المدرسة', 'مواعيد المدرسة', 'العنوان',
    'اسم الاب', 'الرقم القومى لولى الامر', 'بطاقة ولى الامر سارية حتى', 'وظيفة ولى الامر', 'اسم الام', 'الرقم القومى للام', 'بطاقة الام سارية حتى', 'وظيفة الام',
    'رقم الهاتف', 'رقم محمول', 'رقم احد الاقارب', 'ملاحظات هامة', 'ملاحظات', 'القبول']
  const ws = wb.addWorksheet('بيانات الطلاب', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] })
  ws.addRow(head)
  ws.getRow(1).font = bold
  ws.getRow(1).eachCell((c) => (c.fill = fill))
  head.forEach((h, i) => (ws.getColumn(i + 1).width = Math.max(12, h.length + 3)))
  for (const e of enr) {
    const s = S.get(e.student_id as string) ?? {}
    const p = P.get(e.student_id as string) ?? {}
    const g = G.get(s.guardian_id as string) ?? {}
    const a = A.get(e.student_id as string) ?? {}
    const nums = ph.get(e.student_id as string) ?? []
    ws.addRow([
      d(s.created_at), s.full_name, s.gender, p.national_id ?? '', (e.grade as string).replace(/\s+/g, ''), a.status === 'مقبول' ? 'مقيد' : 'مستجد', s.school, s.school_shift, p.address ?? '',
      p.father_name ?? '', g.national_id ?? '', d(g.id_valid_until), g.job ?? '', p.mother_name ?? '', p.mother_national_id ?? '', d(p.mother_id_valid_until), p.mother_job ?? '',
      g.phone ?? nums[0] ?? '', nums[1] ?? '', nums[2] ?? '', p.important_notes ?? '', a.papers ?? '', a.status ?? '',
    ].map((x) => (x ?? '') as string))
  }
  for (const c of [4, 11, 15, 18, 19, 20]) ws.getColumn(c).numFmt = '@'

  // attendance: a sheet per grade, a column per class (المادة / نوع الحصة / التاريخ), a row per student
  const sessions = await pages<Row>((a, b) =>
    sdb().from('class_sessions').select('id, on_date, subject, kind, activity, slot_id').gte('on_date', term.starts_on).lte('on_date', term.ends_on).not('attendance_at', 'is', null).order('on_date').range(a, b),
  )
  const att = (await Promise.all(chunk(sessions.map((s) => s.id as string)).map((c) => pages<Row>((a, b) => sdb().from('attendance').select('session_id, student_id, mark').in('session_id', c).range(a, b))))).flat()
  const slotIds = [...new Set(sessions.map((s) => s.slot_id).filter(Boolean))] as string[]
  const slots = slotIds.length ? ((await supabase.from('schedule_slots').select('id, kind').in('id', slotIds)).data ?? []) : []
  const kindOf = new Map(slots.map((s) => [s.id as string, s.kind as string]))
  const mark = new Map(att.map((x) => [`${x.session_id}|${x.student_id}`, x.mark as string]))
  const grades = [...new Set(enr.map((e) => e.grade as string))]
  for (const gr of grades) {
    const kids = enr.filter((e) => e.grade === gr).map((e) => e.student_id as string).sort((a, b) => String(S.get(a)?.full_name).localeCompare(String(S.get(b)?.full_name), 'ar'))
    const kidSet = new Set(kids)
    const cols = sessions.filter((s) => att.some((x) => x.session_id === s.id && kidSet.has(x.student_id as string)))
    const sh = wb.addWorksheet(gr.slice(0, 31), { views: [{ rightToLeft: true, state: 'frozen', xSplit: 2, ySplit: 4 }] })
    sh.getColumn(1).width = 5
    sh.getColumn(2).width = 30
    sh.getCell('B1').value = 'المادة'
    sh.getCell('B2').value = 'نوع الحصة'
    sh.getCell('B3').value = 'التاريخ'
    sh.getCell('A4').value = 'م'
    sh.getCell('B4').value = 'الاسم'
    cols.forEach((s, i) => {
      const c = 5 + i
      sh.getColumn(c).width = 11
      sh.getCell(1, c).value = s.subject as string
      sh.getCell(2, c).value = s.kind === 'امتحان' ? 'امتحان' : ((s.activity as string) ?? kindOf.get(s.slot_id as string) ?? 'تدريس')
      sh.getCell(3, c).value = d(s.on_date) as string
    })
    for (const r of [1, 2, 3, 4]) sh.getRow(r).font = bold
    kids.forEach((id, i) => {
      const row = sh.getRow(5 + i)
      row.getCell(1).value = i + 1
      row.getCell(2).value = String(S.get(id)?.full_name ?? '')
      cols.forEach((s, j) => {
        const m = mark.get(`${s.id}|${id}`)
        if (m) row.getCell(5 + j).value = m
      })
    })
  }

  const buf = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `الطلاب والحضور - ${term.name}${grade ? ' - ' + grade : ''}.xlsx`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
  return enr.length
}
