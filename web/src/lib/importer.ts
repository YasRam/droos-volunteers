import { supabase } from '@/lib/supabase'
import { errorMessage } from '@/lib/errors'
import type { ParsedRow } from '@/lib/excel'
import { normName } from '@/lib/studentSheet'

export interface ImportResult {
  inserted: number
  /** added, but with something left out (e.g. attendee names that aren't volunteers) */
  warnings?: { line: number; reason: string }[]
  skipped: { line: number; reason: string }[]
  failed: { line: number; reason: string }[]
}

const VOLUNTEER_FIELDS = [
  'full_name_ar', 'full_name_en', 'phone', 'whatsapp', 'email', 'qualification', 'job', 'area',
  'availability_notes', 'referral_source', 'registered_at', 'status', 'main_committee', 'sub_committee',
  'contacted', 'passed_committee_test', 'joined_group', 'is_active', 'bought_tshirt', 'attended_minicamp', 'minicamp_date',
] as const
const HR_FIELDS = ['acceptance', 'interview_date', 'interviewer', 'hr_notes'] as const

const pick = (values: Record<string, unknown>, keys: readonly string[]) =>
  Object.fromEntries(keys.filter((k) => values[k] !== null && values[k] !== undefined).map((k) => [k, values[k]]))

/** Runs `fn` over `items` with at most `limit` in flight, keeping the order of results. */
async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>, onProgress?: (done: number) => void) {
  const out: R[] = new Array(items.length)
  let next = 0
  let done = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await fn(items[i])
        onProgress?.(++done)
      }
    }),
  )
  return out
}

async function fetchColumn(table: string, column: string) {
  const out: string[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(table).select(column).not(column, 'is', null).range(from, from + 999)
    if (error) throw error
    out.push(...(data as unknown as Record<string, string>[]).map((r) => String(r[column]).toLowerCase()))
    if (data.length < 1000) return out
  }
}

export async function importVolunteers(rows: ParsedRow[], onProgress: (done: number) => void): Promise<ImportResult> {
  const result: ImportResult = { inserted: 0, skipped: [], failed: [] }
  // the same person = the same national ID (or, without one, the same name and phone).
  // A shared phone alone isn't: brothers and sisters often register with one number.
  const people: { phone: string; name: string }[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('volunteers').select('phone, full_name_ar').range(from, from + 999)
    if (error) throw error
    for (const r of data) people.push({ phone: String(r.phone), name: normName(r.full_name_ar) })
    if (data.length < 1000) break
  }
  const [emails, nids] = await Promise.all([fetchColumn('volunteers', 'email'), fetchColumn('volunteer_private', 'national_id')])
  const seen = { namePhone: new Set(people.map((p) => `${p.name}|${p.phone}`)), email: new Set(emails), nid: new Set(nids) }

  const todo: ParsedRow[] = []
  for (const r of rows) {
    const v = r.values
    const namePhone = `${normName(String(v.full_name_ar ?? ''))}|${v.phone}`
    const dup = v.national_id && seen.nid.has(String(v.national_id))
      ? 'الرقم القومي متسجل قبل كده'
      : !v.national_id && seen.namePhone.has(namePhone)
        ? 'نفس الاسم ونفس التليفون متسجلين قبل كده'
        : v.email && seen.email.has(String(v.email))
          ? 'الإيميل متسجل لمتطوع تاني (الإيميل لازم يبقى لواحد بس عشان الدخول)'
          : null
    if (dup) {
      result.skipped.push({ line: r.line, reason: dup })
      continue
    }
    seen.namePhone.add(namePhone)
    if (v.email) seen.email.add(String(v.email))
    if (v.national_id) seen.nid.add(String(v.national_id))
    todo.push(r)
  }

  await pool(todo, 4, async (r) => {
    const v = r.values
    const { data, error } = await supabase.from('volunteers').insert(pick(v, VOLUNTEER_FIELDS)).select('id').single()
    if (error) return result.failed.push({ line: r.line, reason: errorMessage(error) })
    const id = (data as { id: string }).id
    const problems: string[] = []
    if (v.national_id) {
      const { error: e } = await supabase.from('volunteer_private').update({ national_id: v.national_id }).eq('volunteer_id', id)
      if (e) problems.push('الرقم القومي: ' + errorMessage(e))
    }
    const hr = pick(v, HR_FIELDS)
    if (Object.keys(hr).length) {
      const { error: e } = await supabase.from('volunteer_hr').update(hr).eq('volunteer_id', id)
      if (e) problems.push('بيانات المقابلة: ' + errorMessage(e))
    }
    result.inserted++
    if (problems.length) result.failed.push({ line: r.line, reason: 'اتضاف، بس: ' + problems.join(' · ') })
  }, onProgress)
  return result
}

async function volunteerIndex() {
  const ids = new Map<string, string>()
  // the same name for two volunteers can't be told apart: those rows need the code
  const byName = new Map<string, string | null>()
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('volunteers').select('id, code, full_name_ar').range(from, from + 999)
    if (error) throw error
    for (const r of data) {
      ids.set(String(r.code).toUpperCase(), r.id)
      const k = normName(r.full_name_ar)
      byName.set(k, byName.has(k) ? null : r.id)
    }
    if (data.length < 1000) break
  }
  return { ids, byName }
}

const splitNames = (v: unknown) =>
  String(v ?? '')
    .split(/[،,\n]/)
    .map((x) => x.trim())
    .filter(Boolean)

/** Meetings and family days: one row each, with the attendees by name; save_meeting adds their participations. */
export async function importMeetings(rows: ParsedRow[], onProgress: (done: number) => void): Promise<ImportResult> {
  const result: ImportResult = { inserted: 0, skipped: [], failed: [], warnings: [] }
  const { byName } = await volunteerIndex()
  const existing = new Set<string>()
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('meetings').select('meeting_date, event, committee').range(from, from + 999)
    if (error) throw error
    for (const m of data) existing.add(`${m.meeting_date}|${m.event}|${m.committee}`)
    if (data.length < 1000) break
  }
  await pool(rows, 3, async (r) => {
    const v = r.values
    const k = `${v.meeting_date}|${v.event}|${v.committee}`
    if (existing.has(k)) return result.skipped.push({ line: r.line, reason: 'متسجل قبل كده' })
    existing.add(k)
    const ids: string[] = []
    const unknown: string[] = []
    for (const n of splitNames(v.attendees)) {
      const id = byName.get(normName(n))
      if (!id) unknown.push(n)
      else if (!ids.includes(id)) ids.push(id)
    }
    const head = v.head_name ? byName.get(normName(String(v.head_name))) : null
    const { error } = await supabase.rpc('save_meeting', {
      p: {
        ...pick(v, ['meeting_date', 'event', 'committee', 'meeting_type', 'goal', 'achievements', 'minutes_link']),
        head_id: head ?? '',
        head_name: head ? '' : (v.head_name ?? ''),
        attendees_extra: Number(v.attendees_extra) || 0,
      },
      p_attendees: ids,
    })
    if (error) return result.failed.push({ line: r.line, reason: errorMessage(error) })
    result.inserted++
    if (unknown.length) result.warnings!.push({ line: r.line, reason: `اتسجل من غير: ${unknown.join('، ')} (مش متطوعين بالاسم ده)` })
  }, onProgress)
  return result
}

/** Camps: the camp (made if it isn't there) and who attended, confirmed like HR does. */
export async function importCamps(rows: ParsedRow[], onProgress: (done: number) => void): Promise<ImportResult> {
  const result: ImportResult = { inserted: 0, skipped: [], failed: [], warnings: [] }
  const { byName } = await volunteerIndex()
  const { data: camps, error } = await supabase.from('camps').select('id, kind, camp_date')
  if (error) throw error
  const found = new Map((camps ?? []).map((c) => [`${c.kind}|${c.camp_date}`, c.id as string]))
  // one at a time: two rows of the same camp must not make it twice
  await pool(rows, 1, async (r) => {
    const v = r.values
    const k = `${v.kind}|${v.camp_date}`
    let id = found.get(k)
    if (!id) {
      const { data, error: e } = await supabase
        .from('camps')
        .insert({ ...pick(v, ['kind', 'title', 'camp_date', 'end_date', 'place', 'notes']), registration_open: false })
        .select('id')
        .single()
      if (e) return result.failed.push({ line: r.line, reason: errorMessage(e) })
      id = (data as { id: string }).id
      found.set(k, id)
    }
    const unknown: string[] = []
    const ids: string[] = []
    for (const n of splitNames(v.attendees)) {
      const vid = byName.get(normName(n))
      if (!vid) unknown.push(n)
      else if (!ids.includes(vid)) ids.push(vid)
    }
    // an old camp is recorded as it happened, even when it breaks today's journey rules
    const { error: e } = await supabase.rpc('import_camp_attendance', { p_camp: id, p_volunteers: ids })
    if (e) return result.failed.push({ line: r.line, reason: errorMessage(e) })
    result.inserted++
    if (unknown.length) result.warnings!.push({ line: r.line, reason: `اتسجل من غير: ${unknown.join('، ')} (مش متطوعين بالاسم ده)` })
  }, onProgress)
  return result
}

export async function importParticipations(rows: ParsedRow[], onProgress: (done: number) => void): Promise<ImportResult> {
  const result: ImportResult = { inserted: 0, skipped: [], failed: [] }
  const { ids, byName } = await volunteerIndex()

  await pool(rows, 6, async (r) => {
    const v = r.values
    let volunteerId: string | null | undefined
    if (v.volunteer_code) {
      volunteerId = ids.get(String(v.volunteer_code))
      if (!volunteerId) return result.failed.push({ line: r.line, reason: `مفيش متطوع بالكود ${v.volunteer_code}` })
    } else {
      volunteerId = byName.get(normName(String(v.volunteer_name)))
      if (volunteerId === null) return result.failed.push({ line: r.line, reason: `فيه أكتر من متطوع اسمه «${v.volunteer_name}»: اكتب الكود` })
      if (!volunteerId) return result.failed.push({ line: r.line, reason: `مفيش متطوع اسمه «${v.volunteer_name}»` })
    }
    const payload = { ...pick(v, ['activity_date', 'event', 'subject', 'grade', 'place', 'beneficiaries', 'notes']), volunteer_id: volunteerId }
    const { error } = await supabase.from('participations').insert(payload)
    if (!error) return result.inserted++
    if (error.code === '23505') return result.skipped.push({ line: r.line, reason: 'متسجلة قبل كده' })
    result.failed.push({ line: r.line, reason: errorMessage(error) })
  }, onProgress)
  return result
}

// ------------------------------------------------------------------ checking before adding

const label = (r: ParsedRow) => {
  const v = r.values
  return String(v.full_name_ar ?? v.volunteer_name ?? v.volunteer_code ?? v.title ?? v.kind ?? v.committee ?? '')
}
const today = () => new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 10)

/**
 * Looks at the whole file against itself and against what's in the site, before anything is added:
 * fills each row's `errors` (won't be added), `skip` (already there) and `warnings` (added, but check it).
 */
export async function checkImport(kind: 'volunteers' | 'participations' | 'meetings' | 'camps', rows: ParsedRow[]): Promise<ParsedRow[]> {
  const out = rows.map((r) => ({ ...r, errors: [...r.errors], warnings: [] as string[], skip: undefined as string | undefined }))
  const { data: lk } = await supabase.from('lookups').select('list, value, parent').eq('is_active', true)
  const lookups = (lk ?? []) as { list: string; value: string; parent: string | null }[]
  const inList = (list: string, value: unknown, parent?: unknown) => {
    const items = lookups.filter((l) => l.list === list)
    if (!items.length || value === null || value === undefined || value === '') return true
    return items.some((l) => normName(l.value) === normName(String(value)) && (parent === undefined || l.parent === null || l.parent === parent))
  }
  const future = (r: ParsedRow, key: string, header: string) => {
    const d = r.values[key]
    if (d && d !== 'invalid' && String(d) > today()) r.errors.push(`${header} ${d} لسه مجاش`)
  }
  const firstSeen = new Map<string, number>()
  const sameInFile = (r: ParsedRow, key: string) => {
    const at = firstSeen.get(key)
    if (at === undefined) firstSeen.set(key, r.line)
    return at
  }

  if (kind === 'volunteers') {
    const people: { name: string; phone: string; email: string | null; code: string; id: string }[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from('volunteers').select('id, code, phone, email, full_name_ar').range(from, from + 999)
      if (error) throw error
      for (const p of data) people.push({ id: p.id, code: p.code, phone: String(p.phone ?? ''), email: p.email ? String(p.email).toLowerCase() : null, name: normName(p.full_name_ar) })
      if (data.length < 1000) break
    }
    const nids = new Map<string, string>()
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from('volunteer_private').select('volunteer_id, national_id').not('national_id', 'is', null).range(from, from + 999)
      if (error) throw error
      for (const p of data) nids.set(String(p.national_id), p.volunteer_id)
      if (data.length < 1000) break
    }
    const byId = new Map(people.map((p) => [p.id, p]))
    const who = (p?: { code: string }) => (p ? ` (${p.code})` : '')
    for (const r of out) {
      const v = r.values
      const name = normName(String(v.full_name_ar ?? ''))
      const nid = v.national_id ? String(v.national_id) : null
      if (name && name.split(' ').length < 3) r.warnings.push('الاسم أقل من ثلاثي')
      future(r, 'registered_at', 'تاريخ التسجيل')
      future(r, 'interview_date', 'تاريخ المقابلة')
      if (!inList('اللجنة', v.main_committee)) r.warnings.push(`اللجنة «${v.main_committee}» مش في القوائم`)
      if (r.errors.length) continue
      // the same person: the same national ID, or (without one) the same name and phone
      const inSite = nid && nids.has(nid) ? byId.get(nids.get(nid)!) : null
      if (nid && nids.has(nid)) r.skip = `الرقم القومي متسجل قبل كده${who(inSite ?? undefined)}`
      else if (!nid && people.some((p) => p.name === name && p.phone === v.phone)) r.skip = 'نفس الاسم ونفس التليفون متسجلين قبل كده'
      else if (v.email && people.some((p) => p.email === v.email)) r.errors.push(`الإيميل متسجل لمتطوع تاني${who(people.find((p) => p.email === v.email))} (الإيميل لازم يبقى لواحد بس عشان الدخول)`)
      if (r.skip || r.errors.length) continue
      let at = nid ? sameInFile(r, 'nid:' + nid) : sameInFile(r, `np:${name}|${v.phone}`)
      if (at !== undefined) {
        r.errors.push(nid ? `نفس الرقم القومي في صف ${at}: ادمجهم في صف واحد` : `نفس الاسم والتليفون في صف ${at}: ادمجهم في صف واحد`)
        continue
      }
      if (v.email) {
        at = sameInFile(r, 'mail:' + v.email)
        if (at !== undefined) r.errors.push(`نفس الإيميل في صف ${at} (الإيميل لازم يبقى لواحد بس)`)
      }
      const sameName = people.find((p) => p.name === name)
      if (sameName) r.warnings.push(`فيه متطوع متسجل بنفس الاسم${who(sameName)}: اتأكد إنه مش نفس الشخص برقم قومي مختلف`)
      const sameNameInFile = sameInFile(r, 'name:' + name)
      if (sameNameInFile !== undefined) r.warnings.push(`نفس الاسم في صف ${sameNameInFile} برقم قومي أو تليفون مختلف`)
      const phoneOwner = people.find((p) => p.phone === v.phone && p.name !== name)
      if (phoneOwner) r.warnings.push(`التليفون متسجل لمتطوع تاني${who(phoneOwner)} (عادي لو إخوات)`)
    }
    return out
  }

  const { ids, byName } = await volunteerIndex()
  const findName = (n: string) => byName.get(normName(n))

  if (kind === 'participations') {
    const codeOf = new Map([...ids].map(([code, id]) => [id, code]))
    for (const r of out) {
      const v = r.values
      future(r, 'activity_date', 'التاريخ')
      let id: string | null | undefined
      if (v.volunteer_code) {
        id = ids.get(String(v.volunteer_code))
        if (!id) r.errors.push(`مفيش متطوع بالكود ${v.volunteer_code}`)
        else if (v.volunteer_name && findName(String(v.volunteer_name)) && findName(String(v.volunteer_name)) !== id)
          r.warnings.push(`الكود ${v.volunteer_code} لمتطوع تاني غير «${v.volunteer_name}» (هيتسجل للكود)`)
      } else if (v.volunteer_name) {
        id = findName(String(v.volunteer_name))
        if (id === null) r.errors.push(`فيه أكتر من متطوع اسمه «${v.volunteer_name}»: اكتب الكود`)
        else if (!id) r.errors.push(`مفيش متطوع اسمه «${v.volunteer_name}»`)
      }
      if (!inList('السنة الدراسية', v.grade) && !String(v.grade ?? '').includes('،')) r.warnings.push(`السنة «${v.grade}» مش في القوائم`)
      if (!inList('المكان', v.place)) r.warnings.push(`المكان «${v.place}» مش في القوائم`)
      if (!inList('الحدث', v.event)) r.warnings.push(`الحدث «${v.event}» مش في القوائم`)
      else if (v.subject && !inList('نوع الحدث', v.subject, v.event)) r.warnings.push(`«${v.subject}» مش من أنواع «${v.event}» في القوائم`)
      if (r.errors.length || !id) continue
      const at = sameInFile(r, [id, v.activity_date, v.event, v.subject ?? '', v.grade ?? ''].join('|'))
      if (at !== undefined) r.skip = `مكررة في صف ${at} (نفس المتطوع ${codeOf.get(id) ?? ''} واليوم والحدث)`
    }
    return out
  }

  const unknownNames = (r: ParsedRow) => {
    const unknown: string[] = []
    const twice: string[] = []
    const many: string[] = []
    const got = new Set<string>()
    for (const n of splitNames(r.values.attendees)) {
      const id = findName(n)
      if (id === null) many.push(n)
      else if (!id) unknown.push(n)
      else if (got.has(id)) twice.push(n)
      else got.add(id)
    }
    if (unknown.length) r.warnings!.push(`مش متطوعين بالاسم ده (مش هيتسجلوا): ${unknown.join('، ')}`)
    if (many.length) r.warnings!.push(`فيه أكتر من متطوع بالاسم ده (مش هيتسجلوا): ${many.join('، ')}`)
    if (twice.length) r.warnings!.push(`مكتوبين مرتين: ${twice.join('، ')}`)
    return got.size
  }

  if (kind === 'meetings') {
    const existing = new Set<string>()
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from('meetings').select('meeting_date, event, committee').range(from, from + 999)
      if (error) throw error
      for (const m of data) existing.add(`${m.meeting_date}|${m.event}|${m.committee}`)
      if (data.length < 1000) break
    }
    for (const r of out) {
      const v = r.values
      future(r, 'meeting_date', 'التاريخ')
      if (!inList('اللجنة', v.committee)) r.warnings.push(`اللجنة «${v.committee}» مش في القوائم`)
      if (!inList('مكان الاجتماع', v.meeting_type)) r.warnings.push(`المكان «${v.meeting_type}» مش في قايمة «مكان الاجتماع»`)
      if (v.head_name && !findName(String(v.head_name))) r.warnings.push(`الهيد «${v.head_name}» مش متطوع بالاسم ده (هيتكتب اسمه بس)`)
      const n = unknownNames(r)
      if (v.attendees && !n && !(Number(v.attendees_extra) > 0)) r.errors.push('ولا اسم من الحاضرين متطوع متسجل')
      if (r.errors.length) continue
      const k = `${v.meeting_date}|${v.event}|${v.committee}`
      const at = sameInFile(r, k)
      if (existing.has(k)) r.skip = 'متسجل قبل كده (نفس التاريخ والنوع واللجنة)'
      else if (at !== undefined) r.skip = `مكرر في صف ${at} (نفس التاريخ والنوع واللجنة): ادمج الحاضرين في صف واحد`
    }
    return out
  }

  // camps
  const { data: camps, error } = await supabase.from('camps').select('kind, camp_date')
  if (error) throw error
  const found = new Set((camps ?? []).map((c) => `${c.kind}|${c.camp_date}`))
  for (const r of out) {
    const v = r.values
    future(r, 'camp_date', 'تاريخ الكامب')
    const n = unknownNames(r)
    if (!n) r.errors.push('ولا اسم من الحاضرين متطوع متسجل')
    if (r.errors.length) continue
    const k = `${v.kind}|${v.camp_date}`
    if (found.has(k)) r.warnings.push('الكامب ده متسجل قبل كده: الحاضرين هيتضافوا عليه')
    const at = sameInFile(r, k)
    if (at !== undefined) r.warnings.push(`نفس الكامب في صف ${at}: الحاضرين هيتضافوا على نفس الكامب`)
  }
  return out
}

export { label as rowLabel }
