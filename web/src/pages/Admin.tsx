import OrgInfoEditor from '@/components/OrgInfoEditor'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowDown, ArrowUp, Check, GripVertical, CircleAlert, CircleCheck, Download, Eye, FileSpreadsheet, Upload, EyeOff, FolderOpen, HardDrive, Link2, Lock, MessageCircle, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, Tabs } from '@/components/ui'
import { fmtDateTime, useSetting } from '@/lib/data'
import { toastError } from '@/lib/errors'
import { RulesEditor } from '@/components/Rules'
import { StudentRulesPage } from '@/components/StudentRules'
import { usePermissions } from '@/lib/auth'
import { DataSection } from '@/pages/DataTools'
import { useSearchParams } from 'react-router-dom'
import { locale } from '@/lib/i18n'
import { supabase } from '@/lib/supabase'
import { backupToXlsx, xlsxToBackup, type BackupFile } from '@/lib/backupXlsx'
import type { Lookup } from '@/lib/types'
import { ask } from '@/components/ConfirmDialog'

type Tab = 'lists' | 'groups' | 'stages' | 'data' | 'rules' | 'org'

export default function Admin() {
  const p = usePermissions()
  const [params, setParams] = useSearchParams()
  const tabs = [
    ...(p.can('settings.manage') ? [{ value: 'lists' as Tab, label: 'القوائم' }, { value: 'groups' as Tab, label: 'جروبات الواتساب' }, { value: 'org' as Tab, label: 'صفحة الجمعية' }] : []),
    ...(p.can('stages.manage') ? [{ value: 'stages' as Tab, label: 'مراحل التطوع' }] : []),
    ...(p.can('rules.manage') || p.can('students.edit') ? [{ value: 'rules' as Tab, label: 'القواعد' }] : []),
    ...(p.can('data.export') || p.can('backup.manage') || p.can('settings.manage') || (p.can('students.edit') && p.can('students.view_sensitive')) ? [{ value: 'data' as Tab, label: 'البيانات والنسخ الاحتياطية' }] : []),
  ]
  const tab = (tabs.find((t) => t.value === params.get('tab'))?.value ?? tabs[0]?.value) as Tab
  return (
    <>
      <PageHeader title={p.can('settings.manage') ? 'الإعدادات' : 'البيانات'} subtitle="القوايم، وجروبات الواتساب، وتنزيل البيانات والنسخ الاحتياطية" />
      <Tabs value={tab} onChange={(t) => setParams({ tab: t })} tabs={tabs} />
      {tab === 'lists' && <Lists />}
      {tab === 'groups' && <Groups />}
      {tab === 'org' && <OrgInfoEditor />}
      {tab === 'stages' && <StagesSettings withRules={false} />}
      {tab === 'rules' && (
        <div className="grid gap-6 xl:grid-cols-2">
          {p.can('rules.manage') && (
            <section>
              <h2 className="mb-2 text-lg font-bold">قواعد المتطوعين</h2>
              <RulesEditor />
            </section>
          )}
          {(p.can('students.view_all') || p.can('students.edit')) && (
            <section>
              <StudentRulesPage />
            </section>
          )}
        </div>
      )}
      {tab === 'data' && (
        <div className="space-y-6">
          {(p.can('data.export') || p.can('data.import') || (p.can('students.edit') && p.can('students.view_sensitive'))) && (
            <section>
              <h2 className="mb-2 font-bold">Excel</h2>
              <DataSection />
            </section>
          )}
          {p.can('backup.manage') && (
            <section>
              <h2 className="mb-2 font-bold">نسخة احتياطية من الموقع</h2>
              <SiteBackup />
            </section>
          )}
          {p.can('settings.manage') && (
            <section>
              <h2 className="mb-2 font-bold">النسخ الأسبوعي على جوجل درايف</h2>
              <Backups />
            </section>
          )}
        </div>
      )}
    </>
  )
}

function useAllLookups() {
  return useQuery({
    queryKey: ['admin', 'lookups'],
    queryFn: async () => {
      const { data, error } = await supabase.from('lookups').select('*').order('sort_order').order('value')
      if (error) throw error
      return data as Lookup[]
    },
  })
}

// Status lists are database enums: renaming changes every record, delete only hides.
const ENUM_LISTS = new Set(['حالة المتطوع', 'حالة القبول'])
// Values the app's own rules depend on (filters, the 3-month test, the tree).
const LOCKED: Record<string, string[]> = { 'حالة المتطوع': ['تحت المتابعة', 'خارج المتابعة'], 'حالة القبول': ['اختبار', 'مقبول'] }
const isLocked = (r: Lookup) => LOCKED[r.list]?.includes(r.value) ?? false
const LIST_HINT: Record<string, string> = {
  اللجنة: 'لجان النشاط. التغيير هنا بيتطبق على المتطوعين وليدر اللجان.',
  الحدث: 'أنواع الأنشطة، ومع كل واحد بتختار الخانات اللي بيطلبها. «الأنواع» جوه كل حدث: المواد أو أنواع النشاط اللي تبعه، وبتتضاف لوحدها لما حد يسجّل نوع جديد ويتقبل.',
  'السنة الدراسية': 'سنين الطلاب في التدريس والجدول.',
  المكان: 'أماكن الأنشطة والاجتماعات والأيام العائلية.',
  'حالة المتطوع': 'حالات المتطوعين. تغيير الاسم بيغيّره في كل المتطوعين. القيم اللي عليها قفل السيستم بيعتمد عليها.',
  'نوع الحصة': 'أنواع الحصص (تدريس، تأسيس، كورس، امتحان، ورشة، ندوة). المتطوع بيتسجله النوع ده في المتابعة لما الحصة تتسجل.',
  'لمين': 'الحصة أو مجموعة الطلاب لمين (الكل، بنات بس، ولاد بس، تأسيس...).',
  'السنة الدراسية للمتطوع': 'سنة المتطوع الدراسية (طالب، خريج...).',
  'حالة القبول': 'درجات القبول في المقابلة. تغيير الاسم بيغيّره في كل الملفات. القيم اللي عليها قفل السيستم بيعتمد عليها.',
  'مقاس التيشيرت': 'المقاسات في طلب التيشيرت.',
  'صلة ولي الأمر': 'صلة ولي الأمر بالطالب لما مش الأب أو الأم.',
  'نوع الحدث': 'المواد وأنواع النشاط. كل نوع مكتوب مرة واحدة، وجنبه الأحداث اللي بيظهر تحتها: دوس على الحدث عشان تضيفه أو تشيله.',
}
// Every list the system uses shows up here, even an empty one, so it can be filled.
const DEFAULT_ORDER = ['اللجنة', 'الحدث', 'نوع الحدث', 'السنة الدراسية', 'المكان', 'نوع الحصة', 'لمين', 'حالة المتطوع', 'حالة القبول', 'السنة الدراسية للمتطوع', 'مقاس التيشيرت', 'صلة ولي الأمر']
// Which column of the evaluation sheet («اقتراح») an event counts in
const REPORT_COLUMNS: Record<string, string> = {
  classes: 'عدد الحصص',
  foundation: 'حصص التأسيس',
  content: 'تحضير محتوى',
  exam: 'امتحانات شهرية',
  organizers: 'متطوعين التنظيم',
  admin: 'اداريات وانترفيوهات',
  meetings: 'الاجتماعات',
  camps: 'الكامبات',
  workshop: 'ورشة فنية',
  sports: 'يوم رياضي',
  trips: 'رحلات',
  behavior: 'حصص السلوكية',
  religious: 'ندوات دينية',
  quran: 'تحفيظ القرآن',
  calls: 'اتصالات',
  media: 'كرنفالات ودعاية',
  courses: 'كورسات',
  events: 'ايفينتات',
}
const FORM_LABEL = { teaching: 'مادة + سنة + عدد طلاب', optional: 'نوع حدث اختياري', none: 'من غير نوع حدث', calls: 'عدد المكالمات ومدتها' } as const

function Lists() {
  const qc = useQueryClient()
  const q = useAllLookups()
  const savedOrder = useSetting('lists_order')
  const listNames = useMemo(() => {
    let saved: string[] = []
    try {
      saved = JSON.parse(savedOrder.data ?? '[]')
    } catch {
      saved = []
    }
    return [...new Set([...saved, ...DEFAULT_ORDER, ...(q.data ?? []).map((r) => r.list)])]
  }, [q.data, savedOrder.data])
  // The order of the lists themselves: the important ones on top
  const [draggedList, setDraggedList] = useState<number | null>(null)
  const moveListTo = async (from: number, to: number) => {
    if (from === to) return
    const order = [...listNames]
    const [x] = order.splice(from, 1)
    order.splice(to, 0, x)
    const { error } = await supabase.from('app_settings').upsert({ key: 'lists_order', value: JSON.stringify(order) })
    if (error) return toastError(error)
    qc.invalidateQueries({ queryKey: ['setting', 'lists_order'] })
  }
  const [picked, setPicked] = useState('')
  const current = picked || listNames[0] || ''
  const rows = (q.data ?? []).filter((r) => r.list === current)
  // Move a value (arrows or drag): renumber the whole list so the order is always clean
  const [dragged, setDragged] = useState<number | null>(null)
  const swap = (list: Lookup[], i: number, dir: -1 | 1) => moveTo(list, i, i + dir)
  const moveTo = async (list: Lookup[], from: number, to: number) => {
    if (from === to || to < 0 || to >= list.length) return
    const order = [...list]
    const [x] = order.splice(from, 1)
    order.splice(to, 0, x)
    const changed = order.map((r, k) => ({ id: r.id, sort_order: (k + 1) * 10 })).filter((r, k) => order[k].sort_order !== r.sort_order)
    for (const c of changed) {
      const { error } = await supabase.from('lookups').update({ sort_order: c.sort_order }).eq('id', c.id)
      if (error) return toastError(error)
    }
    refresh()
  }
  const types = (q.data ?? []).filter((r) => r.list === 'نوع الحدث')
  const [openEvent, setOpenEvent] = useState<string | null>(null)
  const [value, setValue] = useState('')
  const [editing, setEditing] = useState<Lookup | null>(null)
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'lookups'] })
    qc.invalidateQueries({ queryKey: ['lookups'] })
  }

  const add = useMutation({
    mutationFn: async () => {
      if (!value.trim()) throw { message: 'اكتب القيمة' }
      const sort = Math.max(0, ...rows.map((r) => r.sort_order)) + 1
      const { error } = await supabase
        .from('lookups')
        .insert({ list: current, value: value.trim(), parent: null, sort_order: sort, form: current === 'الحدث' ? 'optional' : null })
      if (error) throw error
    },
    onSuccess: () => {
      setValue('')
      toast.success('اتضافت')
      refresh()
    },
    onError: (e) => toastError((e as { code?: string }).code === '23505' ? { message: 'القيمة دي موجودة قبل كده' } : e),
  })
  const patch = async (r: Lookup, change: Partial<Lookup>) => {
    const { error } = await supabase.from('lookups').update(change).eq('id', r.id)
    if (error) toastError(error)
    else refresh()
  }

  if (q.isLoading) return <Spinner />
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[14rem_minmax(0,1fr)]">
      {/* list picker: chips on phones, a side list on desktop */}
      <Card className="h-fit p-2">
        <div className="flex gap-1.5 overflow-x-auto lg:flex-col">
          {listNames.map((n, li) => (
            <div
              key={n}
              draggable
              onDragStart={() => setDraggedList(li)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggedList !== null) moveListTo(draggedList, li)
                setDraggedList(null)
              }}
              title="اسحبها لفوق أو لتحت عشان ترتبها"
              className={clsx('group flex shrink-0 cursor-grab items-center gap-1', draggedList === li && 'opacity-40')}
            >
            <GripVertical className="hidden size-4 shrink-0 text-muted lg:block" />
            <button
              onClick={() => {
                setPicked(n)
                setOpenEvent(null)
              }}
              className={clsx(
                'flex flex-1 shrink-0 items-center justify-between gap-2 rounded-xl px-3 py-2 text-start text-sm font-semibold',
                n === current ? 'bg-brand-700 text-white' : 'hover:bg-surface',
              )}
            >
              <span className="flex items-center gap-1.5">
                {n}
              </span>
              <span className={clsx('text-xs', n === current ? 'opacity-80' : 'text-muted')}>{(q.data ?? []).filter((r) => r.list === n).length || 'فاضية'}</span>
            </button>
            </div>
          ))}
        </div>
      </Card>

      <div className="min-w-0 space-y-3">
        <Card>
          <p className="font-bold">{current}</p>
          <p className="text-xs text-muted">{LIST_HINT[current] ?? 'قيم بتظهر في الاختيارات.'}</p>
          <p className="mt-1 text-xs text-muted">رتّب القيم بالأسهم أو اسحبها بالماوس: الأهم فوق بيظهر الأول في الاختيارات. ترتيب القوايم نفسها: اسحب اسم القايمة لفوق أو لتحت.</p>
          {current !== 'نوع الحدث' && (
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <div className="min-w-48 flex-1">
                <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="قيمة جديدة" onKeyDown={(e) => e.key === 'Enter' && add.mutate()} />
              </div>
              <Button onClick={() => add.mutate()} loading={add.isPending}>
                <Plus className="size-4" /> إضافة
              </Button>
            </div>
          )}
        </Card>

        {current === 'نوع الحدث' && (
          <AllTypes types={types} events={(q.data ?? []).filter((r) => r.list === 'الحدث').map((r) => r.value)} onEdit={setEditing} onChange={refresh} />
        )}
        {current !== 'نوع الحدث' && rows.length === 0 && (
          <Card className="text-sm text-muted">القايمة دي فاضية. ضيف أول قيمة من فوق.</Card>
        )}
        {current !== 'نوع الحدث' && rows.length > 0 && (
        <Card className="divide-y divide-line p-0">
          {rows.map((r, i) => (
            <div
              key={r.id}
              draggable
              onDragStart={() => setDragged(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragged !== null) moveTo(rows, dragged, i)
                setDragged(null)
              }}
              className={clsx('cursor-grab', dragged === i && 'opacity-40')}
            >
            <div className={clsx('flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5', !r.is_active && 'bg-gray-50')}>
              <div className="flex flex-col">
                <button onClick={() => swap(rows, i, -1)} disabled={i === 0} className="text-muted disabled:opacity-30" aria-label="لفوق" title="لفوق">
                  <ArrowUp className="size-4" />
                </button>
                <button onClick={() => swap(rows, i, 1)} disabled={i === rows.length - 1} className="text-muted disabled:opacity-30" aria-label="لتحت" title="لتحت">
                  <ArrowDown className="size-4" />
                </button>
              </div>
              <div className="min-w-0 flex-1 basis-40">
                <p className={clsx('flex items-center gap-1.5 truncate font-semibold', !r.is_active && 'text-muted line-through')}>
                  {isLocked(r) && <Lock className="size-3.5 shrink-0 text-muted" aria-label="ثابتة" />}
                  {r.value}
                </p>
                <div className="flex flex-wrap gap-1 text-xs">
                  {r.parent && <Badge>تبع {r.parent}</Badge>}
                  {current === 'اللجنة' && r.link && (
                    <Badge tone="green">
                      <MessageCircle className="me-1 inline size-3" />
                      ليها جروب
                    </Badge>
                  )}
                  {!r.is_active && <Badge>مخفية من الاختيارات</Badge>}
                </div>
              </div>
              {current === 'الحدث' && (
                <Select
                  className="w-48"
                  value={r.form ?? 'optional'}
                  onChange={(e) => patch(r, { form: e.target.value as Lookup['form'] })}
                  options={Object.entries(FORM_LABEL).map(([v, label]) => ({ value: v, label }))}
                  aria-label="الخانات المطلوبة"
                />
              )}
              {current === 'الحدث' && r.value !== 'تحضير محتوى' && (
                <label className="flex items-center gap-1.5 text-xs" title="بيتسجل معاه «تحضير محتوى» يتعمل ويتمسح معاه">
                  <input type="checkbox" className="size-4 accent-brand-700" checked={Boolean(r.with_content)} onChange={(e) => patch(r, { with_content: e.target.checked })} />
                  معاه تحضير محتوى
                </label>
              )}
              {current === 'الحدث' && (
                <Select
                  className="w-44"
                  value={r.report_column ?? ''}
                  onChange={(e) => patch(r, { report_column: e.target.value || null })}
                  placeholder="شيت التقييم: أخرى"
                  options={Object.entries(REPORT_COLUMNS).map(([v, label]) => ({ value: v, label: `شيت التقييم: ${label}` }))}
                  aria-label="عمود شيت التقييم"
                />
              )}
              {!isLocked(r) && (
                <div className="flex items-center">
                  <Button variant="ghost" size="sm" onClick={() => patch(r, { is_active: !r.is_active })} title={r.is_active ? 'إخفاء من الاختيارات' : 'إظهار في الاختيارات'} aria-label="إخفاء أو إظهار">
                    {r.is_active ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setEditing(r)} title="تعديل أو مسح" aria-label="تعديل">
                    <Pencil className="size-4" />
                  </Button>
                </div>
              )}
              {current === 'الحدث' && (
                <Button variant="secondary" size="sm" onClick={() => setOpenEvent(openEvent === r.value ? null : r.value)} aria-expanded={openEvent === r.value}>
                  الأنواع ({types.filter((t) => t.parent === r.value).length})
                </Button>
              )}
            </div>
            {current === 'الحدث' && openEvent === r.value && (
              <EventTypes event={r.value} types={types.filter((t) => t.parent === r.value)} onEdit={setEditing} onChange={refresh} />
            )}
            </div>
          ))}
        </Card>
        )}
        {current === 'الحدث' && types.some((t) => !t.parent) && (
          <Card className="p-0">
            <p className="px-4 pt-3 text-sm font-bold">أنواع عامة (من غير حدث)</p>
            <EventTypes event={null} types={types.filter((t) => !t.parent)} onEdit={setEditing} onChange={refresh} />
          </Card>
        )}
        {(
          <p className="text-xs text-muted">
            <EyeOff className="inline size-3.5" /> الإخفاء بيشيل القيمة من الاختيارات بس. والمسح كمان مش بيمسح حاجة من البيانات المتسجلة: اللي اتسجل بيها بيفضل زي ما هو.
          </p>
        )}
      </div>
      {editing && <EditValue row={editing} onClose={() => setEditing(null)} onDone={refresh} />}
    </div>
  )
}

function EditValue({ row, onClose, onDone }: { row: Lookup; onClose: () => void; onDone: () => void }) {
  const [value, setValue] = useState(row.value)
  const [updateData, setUpdateData] = useState(true)
  const all = useAllLookups().data
  const sameIds = row.list === 'نوع الحدث' ? (all ?? []).filter((x) => x.list === row.list && x.value === row.value).map((x) => x.id) : [row.id]
  const usage = useQuery({
    queryKey: ['lookup-usage', row.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('lookup_usage', { p_id: row.id })
      if (error) throw error
      return Number(data ?? 0)
    },
  })
  const rename = useMutation({
    mutationFn: async () => {
      // a type is renamed under every event it belongs to
      let n = 0
      for (const id of sameIds) {
        const { data, error } = await supabase.rpc('rename_lookup', { p_id: id, p_value: value, p_update_data: updateData })
        if (error) throw error
        n += Number((data as { rows: number }).rows)
      }
      return n
    },
    onSuccess: (n) => {
      toast.success(n && (updateData || ENUM_LISTS.has(row.list)) ? `اتغيّرت، و${n} سجل اتحدّث` : 'اتغيّرت')
      onDone()
      onClose()
    },
    onError: toastError,
  })
  const [deleting, setDeleting] = useState(false)
  const [moveTo, setMoveTo] = useState('')
  // the same list only (for a type: the types of the same event)
  const siblings = [
    ...new Set(
      (all ?? [])
        .filter((x) => x.list === row.list && x.value !== row.value && x.is_active && (row.list !== 'نوع الحدث' || x.parent === row.parent))
        .map((x) => x.value) ?? [],
    ),
  ]
  const remove = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('delete_lookup', { p_id: row.id, p_replace_with: moveTo || null })
      if (error) throw error
      return Number((data as { rows: number } | null)?.rows ?? 0)
    },
    onSuccess: (moved) => {
      toast.success(moved ? `اتشالت، و${moved} سجل اتنقل لـ «${moveTo}»` : 'اتشالت من القايمة')
      onDone()
      onClose()
    },
    onError: toastError,
  })
  const n = usage.data ?? 0
  const isEnum = ENUM_LISTS.has(row.list)
  // an event type: move it to another event, or add it under one more
  const isType = row.list === 'نوع الحدث'
  const eventNames = (all ?? []).filter((x) => x.list === 'الحدث').map((x) => x.value)
  const [target, setTarget] = useState('')
  const relink = useMutation({
    mutationFn: async (copy: boolean) => {
      if (!target) throw { message: 'اختار الحدث' }
      const { error } = copy
        ? await supabase.from('lookups').insert({ list: row.list, value: row.value, parent: target, sort_order: row.sort_order })
        : await supabase.from('lookups').update({ parent: target }).eq('id', row.id)
      if (error) throw (error as { code?: string }).code === '23505' ? { message: `«${row.value}» موجود تحت «${target}» قبل كده` } : error
      return copy
    },
    onSuccess: (copy) => {
      toast.success(copy ? `اتضاف كمان تحت «${target}»` : `اتنقل لـ «${target}»`)
      onDone()
      onClose()
    },
    onError: toastError,
  })
  return (
    <Modal open onClose={onClose} title={row.parent ? `«${row.value}» تبع ${row.parent}` : `«${row.value}» في ${row.list}`}>
      <div className="space-y-4">
        <p className="rounded-xl bg-surface px-3 py-2 text-sm">{usage.isLoading ? 'بيعدّ...' : n ? `متسجلة في ${n} سجل في البيانات.` : 'مش مستخدمة في أي بيانات.'}</p>
        <Field label="الاسم الجديد">
          <Input value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
        {isEnum && <p className="text-xs text-muted">الاسم الجديد هيتغيّر في كل البيانات مرة واحدة. والمسح هنا بيخفيها من الاختيارات بس.</p>}
        {isType && (
          <div className="space-y-2 rounded-xl border border-line p-3">
            <p className="text-sm font-semibold">تبع أنهي حدث؟ (دلوقتي: {row.parent ?? 'عام'})</p>
            <Select value={target} onChange={(e) => setTarget(e.target.value)} placeholder="اختار الحدث..." options={eventNames.filter((e) => e !== row.parent)} />
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" className="flex-1" disabled={!target} loading={relink.isPending} onClick={() => relink.mutate(false)}>انقله للحدث ده</Button>
              <Button variant="secondary" className="flex-1" disabled={!target} loading={relink.isPending} onClick={() => relink.mutate(true)}>ضيفه كمان تحته</Button>
            </div>
            <p className="text-xs text-muted">النقل بيغيّر الاختيارات بس، والمشاركات القديمة بتفضل زي ما هي.</p>
          </div>
        )}
        {n > 0 && !isEnum && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-brand-700" checked={updateData} onChange={(e) => setUpdateData(e.target.checked)} />
            <span>
              غيّرها كمان في الـ {n} سجل القديمة
              <span className="block text-xs text-muted">لو شلت العلامة، السجلات القديمة هتفضل بالاسم القديم.</span>
            </span>
          </label>
        )}
        <div className="flex flex-wrap gap-2">
          <Button className="flex-1" onClick={() => rename.mutate()} loading={rename.isPending} disabled={!value.trim() || value.trim() === row.value}>
            <Check className="size-4" /> حفظ الاسم
          </Button>
          <Button variant="secondary" className="text-red-600" onClick={() => setDeleting((d) => !d)}>
            <Trash2 className="size-4" /> {isEnum ? 'إخفاء' : row.parent ? `شيله من «${row.parent}»` : 'مسح من القايمة'}
          </Button>
        </div>
        {deleting && (
          <div className="space-y-3 rounded-xl border border-red-200 bg-red-50/50 p-3">
            {n > 0 ? (
              <>
                <p className="text-sm font-semibold">الـ {n} سجل اللي فيهم «{row.value}» يحصلهم إيه؟</p>
                <label className="flex items-center gap-2 text-sm">
                  <input type="radio" name="del" className="size-4 accent-brand-700" checked={!moveTo} onChange={() => setMoveTo('')} />
                  يفضلوا زي ما هما بالاسم القديم
                </label>
                <label className="flex flex-wrap items-center gap-2 text-sm">
                  <input type="radio" name="del" className="size-4 accent-brand-700" checked={Boolean(moveTo)} onChange={() => setMoveTo(siblings[0] ?? '')} disabled={!siblings.length} />
                  يتنقلوا لـ
                  <Select className="w-48" value={moveTo} onChange={(e) => setMoveTo(e.target.value)} placeholder="اختار..." options={siblings} disabled={!siblings.length} />
                </label>
              </>
            ) : (
              <p className="text-sm">مش مستخدمة في أي بيانات، فمفيش حاجة هتتأثر.</p>
            )}
            <Button className="w-full bg-red-600 hover:bg-red-700" loading={remove.isPending} onClick={() => remove.mutate()}>
              {isEnum ? 'إخفاء' : 'مسح'} «{row.value}»
            </Button>
          </div>
        )}
      </div>
    </Modal>
  )
}

function Groups() {
  const qc = useQueryClient()
  const lookups = useAllLookups()
  const general = useQuery({
    queryKey: ['setting', 'whatsapp_group_link'],
    queryFn: async () => {
      const { data, error } = await supabase.from('app_settings').select('value').eq('key', 'whatsapp_group_link').maybeSingle()
      if (error) throw error
      return (data?.value as string | null) ?? ''
    },
  })
  const team = useQuery({
    queryKey: ['setting', 'team_group_link'],
    queryFn: async () => {
      const { data, error } = await supabase.from('app_settings').select('value').eq('key', 'team_group_link').maybeSingle()
      if (error) throw error
      return (data?.value as string | null) ?? ''
    },
  })
  const committees = (lookups.data ?? []).filter((r) => r.list === 'اللجنة' && r.value !== 'مسئول نشاط')
  const [draft, setDraft] = useState<Record<string, string>>({})

  const save = useMutation({
    mutationFn: async () => {
      for (const [key, v] of Object.entries(draft)) {
        const link = v.trim() || null
        if (link && !/^https:\/\/(chat\.whatsapp\.com|wa\.me)\//.test(link)) throw { message: 'اللينك لازم يبقى لينك جروب واتساب (chat.whatsapp.com)' }
        if (key === 'general' || key === 'team') {
          const { error } = await supabase.from('app_settings').upsert({ key: key === 'team' ? 'team_group_link' : 'whatsapp_group_link', value: link })
          if (error) throw error
        } else {
          const { error } = await supabase.from('lookups').update({ link }).eq('id', Number(key))
          if (error) throw error
        }
      }
    },
    onSuccess: () => {
      toast.success('اتحفظت')
      setDraft({})
      qc.invalidateQueries({ queryKey: ['setting'] })
      qc.invalidateQueries({ queryKey: ['admin', 'lookups'] })
      qc.invalidateQueries({ queryKey: ['lookups'] })
    },
    onError: toastError,
  })

  if (lookups.isLoading || general.isLoading || team.isLoading) return <Spinner />
  const row = (key: string, label: string, hint: string, current: string) => (
    <div key={key} className="grid grid-cols-1 gap-2 px-4 py-3 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-center">
      <div>
        <p className="font-semibold">{label}</p>
        <p className="text-xs text-muted">{hint}</p>
      </div>
      <div className="flex items-center gap-2">
        <Link2 className="size-4 shrink-0 text-muted" />
        <Input dir="ltr" placeholder="https://chat.whatsapp.com/..." value={draft[key] ?? current} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} />
        {(draft[key] ?? current) && (
          <button onClick={() => setDraft((d) => ({ ...d, [key]: '' }))} className="rounded-lg p-1.5 text-muted hover:bg-surface" aria-label="مسح اللينك">
            <X className="size-4" />
          </button>
        )}
      </div>
    </div>
  )
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">كل متطوع بيشوف في الصفحة الرئيسية الجروب العام، وجروب لجنته الأساسية والفرعية. جروب فريق العمل بيظهر للمسئولين وليدر اللجان بس.</p>
      <Card className="divide-y divide-line p-0">
        {row('general', 'الجروب العام', 'لكل المتطوعين', general.data ?? '')}
        {row('team', 'فريق العمل', 'بيظهر لمشروع مسئول ومسئول وليدر اللجان بس', team.data ?? '')}
        {committees.map((c) => row(String(c.id), c.value, `لمتطوعين لجنة ${c.value}`, c.link ?? ''))}
      </Card>
      <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!Object.keys(draft).length}>
        <Check className="size-4" /> حفظ اللينكات
      </Button>
    </div>
  )
}

type BackupRun = { id: number; at: string; ok: boolean; rows: number | null; bytes: number | null; file_name: string | null; error: string | null }

const SCRIPT_URL = 'https://github.com/YasRam/droos-volunteers/blob/main/backup/apps-script/Code.gs'
/** The script saves into this folder (FOLDER_NAME in Code.gs) in the Drive of the account that ran setup. */
const BACKUP_FOLDER = 'نسخ احتياطية - دروس التقوية'
const BACKUP_FOLDER_URL = `https://drive.google.com/drive/search?q=${encodeURIComponent(`type:folder "${BACKUP_FOLDER}"`)}`

/** Daily copy of all data into the owner's Google Drive (via an Apps Script there). */
function Backups() {
  const qc = useQueryClient()
  const [code, setCode] = useState('')
  const [relink, setRelink] = useState(false)
  const linked = useQuery({
    queryKey: ['backup-linked'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('backup_linked')
      if (error) throw error
      return Boolean(data)
    },
  })
  const runs = useQuery({
    queryKey: ['backup-runs'],
    queryFn: async () => {
      const { data, error } = await supabase.from('backup_runs').select('*').order('at', { ascending: false }).limit(15)
      if (error) throw error
      return data as BackupRun[]
    },
  })
  const link = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('set_backup_link', { p_hash: code })
      if (error) throw error
    },
    onSuccess: () => {
      toast.success('اتربط. أول نسخة هتتعمل الساعة 3 الفجر، أو شغّل backup من السكريبت دلوقتي')
      setCode('')
      setRelink(false)
      qc.invalidateQueries({ queryKey: ['backup-linked'] })
    },
    onError: toastError,
  })
  const last = runs.data?.[0]
  const lastOk = runs.data?.find((r) => r.ok)
  const stale = !lastOk || Date.now() - new Date(lastOk.at).getTime() > 8 * 86_400_000
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-start gap-3">
          <HardDrive className="mt-0.5 size-6 shrink-0 text-brand-700" />
          <div className="min-w-0 flex-1">
            <p className="font-bold">نسخة كاملة كل أسبوع في جوجل درايف</p>
            <p className="mt-1 text-sm text-muted">
              كل البيانات (المتطوعين، المشاركات، المقابلات، الصلاحيات، السجل...) بتتحفظ في ملف في الدرايف بتاعك كل جمعة الساعة 3 الفجر. بيتحفظ آخر 3 نسخ (3 أسابيع)، والنسخة الرابعة بتمسح أقدم واحدة. صور البطايق بتتنسخ في فولدر لوحدها. ولو محتاج نسخة دلوقتي، «تنزيل نسخة احتياطية» تحت.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              {linked.isLoading ? null : linked.data ? <Badge tone="green">مربوط</Badge> : <Badge tone="orange">لسه مش مربوط</Badge>}
              {lastOk && (
                <span className={clsx('flex items-center gap-1', stale ? 'text-orange-700' : 'text-emerald-700')}>
                  {stale ? <CircleAlert className="size-4" /> : <CircleCheck className="size-4" />} آخر نسخة ناجحة: {fmtDateTime(lastOk.at)}
                </span>
              )}
              {last && !last.ok && <span className="text-red-600">آخر محاولة فشلت</span>}
            </div>
            <p className="mt-3 text-sm text-muted">
              بتتحفظ في فولدر «{BACKUP_FOLDER}» في درايف الحساب اللي شغّل السكريبت (droosmng@gmail.com){lastOk?.file_name ? `، وآخر ملف اسمه ${lastOk.file_name}` : ''}.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={BACKUP_FOLDER_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-800">
                <FolderOpen className="size-4" /> افتح فولدر النسخ
              </a>
              {linked.data && (
                <Button variant="secondary" onClick={() => setRelink((r) => !r)}>
                  <Link2 className="size-4" /> تغيير الربط
                </Button>
              )}
            </div>
            <p className="mt-1 text-xs text-muted">لو الدرايف فتح على حساب تاني، بدّل لـ droosmng من صورة الحساب فوق.</p>
          </div>
        </div>
      </Card>

      {(!linked.data || relink) && !linked.isLoading && (
      <Card>
        <p className="mb-2 font-bold">{linked.data ? 'تغيير الربط' : 'الربط (مرة واحدة)'}</p>
        <ol className="mb-3 list-decimal space-y-1 ps-5 text-sm text-muted">
          <li>
            افتح <a className="text-brand-700 underline" href="https://script.google.com/home/projects/create" target="_blank" rel="noreferrer">مشروع Apps Script جديد</a> بحساب جوجل اللي عايز النسخ تتحفظ فيه.
          </li>
          <li>
            امسح اللي فيه والصق <a className="text-brand-700 underline" href={SCRIPT_URL} target="_blank" rel="noreferrer">كود السكريبت</a>، واحفظ.
          </li>
          <li>اختار الدالة setup ودوس تشغيل، واقبل الصلاحيات.</li>
          <li>هيطبع «كود الربط» (64 حرف). الصقه هنا.</li>
        </ol>
        <div className="flex gap-2">
          <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="كود الربط" dir="ltr" className="font-mono text-xs" />
          <Button onClick={() => link.mutate()} loading={link.isPending} disabled={code.trim().length !== 64}>
            <Link2 className="size-4" /> ربط
          </Button>
        </div>
        <p className="mt-2 text-xs text-muted">الكود ده بصمة مش كلمة سر، والسر نفسه بيفضل في السكريبت بس.</p>
      </Card>
      )}

      <Card className="p-0">
        <p className="border-b border-line px-4 py-3 font-bold">آخر المحاولات</p>
        {runs.isLoading ? (
          <Spinner />
        ) : !runs.data?.length ? (
          <p className="px-4 py-4 text-sm text-muted">لسه مفيش نسخ.</p>
        ) : (
          <div className="divide-y divide-line">
            {runs.data.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm">
                {r.ok ? <CircleCheck className="size-4 text-emerald-600" /> : <CircleAlert className="size-4 text-red-600" />}
                <span className="font-semibold">{fmtDateTime(r.at)}</span>
                {r.ok ? (
                  <span className="text-muted">
                    {r.rows?.toLocaleString(locale)} صف · {r.bytes ? `${Math.round(r.bytes / 1024).toLocaleString(locale)} ك.ب` : ''}
                  </span>
                ) : (
                  <span className="text-red-600">{r.error}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}


const stamp = () => new Date().toLocaleString('sv-SE', { timeZone: 'Africa/Cairo' }).slice(0, 16).replace(' ', '_').replace(':', '')

/** Reads every table a page at a time (one big call is too heavy for the database) and saves one file. */
async function buildBackup(onProgress?: (text: string) => void): Promise<BackupFile> {
  const { data: names, error } = await supabase.rpc('backup_table_names')
  if (error) throw error
  const tables: Record<string, unknown[]> = {}
  const counts: Record<string, number> = {}
  let rows = 0
  for (const [i, t] of (names as string[]).entries()) {
    onProgress?.(`${i + 1} من ${(names as string[]).length}`)
    const all: unknown[] = []
    for (let from = 0; ; from += 2000) {
      const { data, error: e } = await supabase.rpc('export_backup_part', { p_table: t, p_offset: from, p_limit: 2000 })
      if (e) throw e
      all.push(...(data as unknown[]))
      if ((data as unknown[]).length < 2000) break
    }
    tables[t] = all
    counts[t] = all.length
    rows += all.length
  }
  const { data: who } = await supabase.auth.getUser()
  return { app: 'droos-volunteers', schema: 32, exported_at: new Date().toISOString(), exported_by: who.user?.email, counts, rows, tables } as BackupFile & { schema: number }
}

async function downloadBackup(onProgress?: (text: string) => void): Promise<number> {
  const data = await buildBackup(onProgress)
  const gz = await new Response(new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream('gzip'))).blob()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(gz)
  a.download = `droos-backup-${stamp()}.json.gz`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  return data.rows
}

async function downloadBackupXlsx(onProgress?: (text: string) => void): Promise<number> {
  const data = await buildBackup(onProgress)
  onProgress?.('Excel')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(await backupToXlsx(data))
  a.download = `droos-backup-${stamp()}.xlsx`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  return data.rows
}

/** Puts a file back table by table, a page at a time: one call with the whole file timed out. */
async function restoreBackup(file: BackupFile, onProgress?: (text: string) => void): Promise<Record<string, number>> {
  const { data: order, error } = await supabase.rpc('backup_table_names')
  if (error) throw error
  const present = (order as string[]).filter((t) => file.tables[t])
  const begun = await supabase.rpc('restore_begin', { p_tables: present })
  if (begun.error) throw begun.error
  const counts: Record<string, number> = {}
  for (const [i, t] of present.entries()) {
    const rows = file.tables[t]
    counts[t] = 0
    for (let from = 0; from < rows.length; from += 1000) {
      onProgress?.(`${i + 1} من ${present.length}`)
      const { data, error: e } = await supabase.rpc('restore_part', { p_table: t, p_rows: rows.slice(from, from + 1000) })
      if (e) throw { ...e, message: `${t}: ${e.message}` }
      counts[t] += Number(data)
    }
  }
  const done = await supabase.rpc('restore_finish', { p_tables: present, p_exported_at: file.exported_at, p_counts: counts })
  if (done.error) throw done.error
  return counts
}

async function readBackup(file: File): Promise<BackupFile> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer())
  if (head[0] === 0x50 && head[1] === 0x4b) return xlsxToBackup(await file.arrayBuffer())
  const stream = head[0] === 0x1f && head[1] === 0x8b ? file.stream().pipeThrough(new DecompressionStream('gzip')) : file.stream()
  const parsed = JSON.parse(await new Response(stream).text())
  if (parsed?.app !== 'droos-volunteers' || !parsed.tables) throw { message: 'الملف ده مش نسخة احتياطية من الموقع' }
  return parsed as BackupFile
}

const TABLE_LABEL: Record<string, string> = {
  volunteers: 'متطوع',
  participations: 'مشاركة',
  schedule_slots: 'حصة',
  staff_roles: 'صلاحية',
  certificate_requests: 'طلب شهادة',
  audit_log: 'سطر في السجل',
}

/** Download everything as one file, or put a downloaded file back. */
function SiteBackup() {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState('')
  const [pending, setPending] = useState<BackupFile | null>(null)
  const [confirmText, setConfirmText] = useState('')
  const [restoreStep, setRestoreStep] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const download = async (xlsx?: boolean) => {
    setBusy(true)
    try {
      const n = await (xlsx ? downloadBackupXlsx : downloadBackup)(setStep)
      toast.success(`اتنزّلت نسخة فيها ${n.toLocaleString(locale)} صف`)
    } catch (e) {
      toastError(e)
    } finally {
      setBusy(false)
      setStep('')
    }
  }
  const pick = async (file?: File) => {
    if (!file) return
    try {
      setPending(await readBackup(file))
      setConfirmText('')
    } catch (e) {
      toastError(e)
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }
  const restore = useMutation({
    mutationFn: async () => {
      // Safety copy of what is there now, before replacing it.
      setRestoreStep('بينزّل نسخة من اللي موجود')
      await downloadBackup()
      return { counts: await restoreBackup(pending!, (t) => setRestoreStep(`بيرجّع الجداول ${t}`)) }
    },
    onSettled: () => setRestoreStep(''),
    onSuccess: (r) => {
      toast.success(`اترجعت النسخة: ${r.counts.volunteers ?? 0} متطوع و${r.counts.participations ?? 0} مشاركة`)
      setPending(null)
      qc.invalidateQueries()
    },
    onError: toastError,
  })

  return (
    <Card className="space-y-4">
      <p className="text-sm text-muted">
        ملف واحد فيه كل حاجة: المتطوعين والأرقام القومية والمقابلات والمشاركات والجدول والصلاحيات والسجل. نفس شكل نسخ جوجل درايف، فأي ملف منهم ينفع يترجع من هنا. فيه بيانات شخصية: احفظه في مكان آمن.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => download()} loading={busy}>
          <Download className="size-4" /> {busy && step ? `بيجهّز الجداول ${step}` : 'تنزيل نسخة احتياطية'}
        </Button>
        <Button variant="secondary" onClick={() => download(true)} disabled={busy}>
          <FileSpreadsheet className="size-4" /> نسخة Excel
        </Button>
        <Button variant="secondary" onClick={() => fileRef.current?.click()}>
          <Upload className="size-4" /> استرجاع نسخة
        </Button>
        <input ref={fileRef} type="file" accept=".gz,.json,.xlsx,application/json,application/gzip" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      </div>
      {pending && (
        <Modal open onClose={() => !restore.isPending && setPending(null)} title="استرجاع نسخة احتياطية">
          <div className="space-y-4">
            <div className="rounded-xl bg-surface px-3 py-2 text-sm">
              <p className="font-semibold">النسخة دي اتعملت {fmtDateTime(pending.exported_at)}</p>
              <p className="mt-1 text-muted">
                {Object.entries(TABLE_LABEL)
                  .filter(([k]) => pending.tables[k])
                  .map(([k, label]) => `${(pending.tables[k]?.length ?? 0).toLocaleString(locale)} ${label}`)
                  .join(' · ')}
              </p>
            </div>
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              كل البيانات اللي في الموقع دلوقتي هتتشال وتتحط مكانها النسخة دي. أي حاجة اتسجلت بعد تاريخ النسخة هتضيع. قبل الاسترجاع هتنزل نسخة من الموجود دلوقتي لوحدها، عشان لو حبيت ترجع.
            </p>
            <Field label='اكتب «استرجاع» للتأكيد'>
              <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
            </Field>
            <Button className="w-full bg-red-600 hover:bg-red-700" disabled={confirmText.trim() !== 'استرجاع'} loading={restore.isPending} onClick={() => restore.mutate()}>
              {restoreStep || 'استرجع النسخة'}
            </Button>
            {restore.isPending && <p className="text-xs text-muted">متقفلش الصفحة لحد ما يخلص.</p>}
          </div>
        </Modal>
      )}
    </Card>
  )
}

type StageDef = { key: string; name: string; description: string | null; source: string; self_complete: boolean; sort_order: number; is_active: boolean; is_builtin: boolean }

const SOURCE_LABEL: Record<string, string> = {
  registered: 'بيتعلّم لوحده مع التسجيل',
  interview: 'بيتعلّم لما الـ HR يسجّل المقابلة',
  rules: 'المتطوع بيوافق على القواعد',
  joined_group: 'المتطوع أو ليدر اللجنة',
  committee_test: 'ليدر اللجنة بيعلّمه',
  tshirt: 'بيتعلّم لما طلب التيشيرت يتأكد',
  minicamp: 'بيتعلّم لما يحضر ميني كامب',
  first_activity: 'بيتعلّم مع أول مشاركة مقبولة',
  accepted: 'بيتعلّم لما درجة القبول تبقى «مقبول»',
  manual: 'يدوي',
}

/** The volunteer path: rename, reorder, hide, add stages; and the activity rules text. */
function StagesSettings({ withRules }: { withRules: boolean }) {
  const qc = useQueryClient()
  const q = useQuery({
    queryKey: ['admin', 'stages'],
    queryFn: async () => {
      const { data, error } = await supabase.from('stages').select('*').order('sort_order')
      if (error) throw error
      return data as StageDef[]
    },
  })
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'stages'] })
    qc.invalidateQueries({ queryKey: ['stages'] })
  }
  const patch = async (key: string, change: Partial<StageDef>) => {
    const { error } = await supabase.from('stages').update(change).eq('key', key)
    if (error) toastError(error)
    else refresh()
  }
  const [draft, setDraft] = useState({ name: '', description: '', self_complete: false })
  const add = useMutation({
    mutationFn: async () => {
      if (!draft.name.trim()) throw { message: 'اكتب اسم المرحلة' }
      const sort = Math.max(0, ...(q.data ?? []).map((s) => s.sort_order)) + 10
      const { error } = await supabase.from('stages').insert({
        key: `custom_${Date.now()}`,
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        source: 'manual',
        self_complete: draft.self_complete,
        sort_order: sort,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setDraft({ name: '', description: '', self_complete: false })
      toast.success('المرحلة اتضافت')
      refresh()
    },
    onError: toastError,
  })
  const move = (i: number, dir: -1 | 1) => {
    const list = q.data ?? []
    const a = list[i]
    const b = list[i + dir]
    if (!a || !b) return
    void Promise.all([patch(a.key, { sort_order: b.sort_order }), patch(b.key, { sort_order: a.sort_order })])
  }
  const remove = async (s: StageDef) => {
    if (!(await ask(`تمسح مرحلة «${s.name}»؟`))) return
    const { error } = await supabase.from('stages').delete().eq('key', s.key)
    if (error) toastError(error)
    else refresh()
  }
  if (q.isLoading) return <Spinner />
  return (
    <div className="space-y-4">
      <Card className="p-0">
        <p className="border-b border-line px-4 py-3 text-sm text-muted">
          المراحل دي بتظهر لكل متطوع في الصفحة الرئيسية بالترتيب ده، وبيشوف اللي خلصه واللي فاضل. المراحل اليدوية بيعلّمها اللي معاه صلاحية مراحل التطوع من ملف المتطوع، أو المتطوع نفسه لو اخترت كده.
        </p>
        <div className="divide-y divide-line">
          {q.data?.map((s, i) => (
            <div key={s.key} className={clsx('flex flex-wrap items-center gap-2 px-4 py-2.5', !s.is_active && 'bg-gray-50 opacity-70')}>
              <div className="flex flex-col">
                <button onClick={() => move(i, -1)} disabled={i === 0} className="text-muted disabled:opacity-30" aria-label="لفوق">
                  <ArrowUp className="size-4" />
                </button>
                <button onClick={() => move(i, 1)} disabled={i === (q.data?.length ?? 0) - 1} className="text-muted disabled:opacity-30" aria-label="لتحت">
                  <ArrowDown className="size-4" />
                </button>
              </div>
              <div className="min-w-0 flex-1 basis-48">
                <Input defaultValue={s.name} onBlur={(e) => e.target.value.trim() && e.target.value !== s.name && patch(s.key, { name: e.target.value.trim() })} className="h-9 font-semibold" />
                <Input
                  defaultValue={s.description ?? ''}
                  onBlur={(e) => e.target.value !== (s.description ?? '') && patch(s.key, { description: e.target.value.trim() || null })}
                  placeholder="وصف قصير"
                  className="mt-1 h-8 text-xs"
                />
              </div>
              <Badge>{SOURCE_LABEL[s.source] ?? s.source}</Badge>
              {s.source === 'manual' && (
                <label className="flex items-center gap-1 text-xs">
                  <input type="checkbox" className="size-4 accent-brand-700" checked={s.self_complete} onChange={(e) => patch(s.key, { self_complete: e.target.checked })} />
                  المتطوع يعلّمها بنفسه
                </label>
              )}
              <Button variant="ghost" size="sm" onClick={() => patch(s.key, { is_active: !s.is_active })} title={s.is_active ? 'إخفاء' : 'إظهار'} aria-label="إخفاء أو إظهار">
                {s.is_active ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
              </Button>
              {!s.is_builtin && (
                <Button variant="ghost" size="sm" className="text-red-600" onClick={() => remove(s)} aria-label="مسح">
                  <Trash2 className="size-4" />
                </Button>
              )}
            </div>
          ))}
        </div>
      </Card>
      <Card>
        <p className="mb-3 font-bold">مرحلة جديدة</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="مثلاً: دورة إسعافات أولية" />
          <Input value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="وصف قصير (اختياري)" />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-brand-700" checked={draft.self_complete} onChange={(e) => setDraft({ ...draft, self_complete: e.target.checked })} />
            المتطوع يعلّمها بنفسه
          </label>
          <Button onClick={() => add.mutate()} loading={add.isPending}>
            <Plus className="size-4" /> إضافة
          </Button>
        </div>
      </Card>
      {withRules && <RulesEditor />}
    </div>
  )
}


/** «نوع الحدث»: one line per type with every event it belongs to (add or take it off an event). */
/** The types under one event: in order, added, hidden, renamed, moved to another event. */
/** «نوع الحدث» as one list: each type once, with the events it shows under as chips to switch on and off. */
function AllTypes({ types, events, onEdit, onChange }: { types: Lookup[]; events: string[]; onEdit: (r: Lookup) => void; onChange: () => void }) {
  const [search, setSearch] = useState('')
  const [value, setValue] = useState('')
  const [pick, setPick] = useState<string[]>([])
  const [dragged, setDragged] = useState<number | null>(null)
  const values = useMemo(() => {
    const by = new Map<string, Lookup[]>()
    for (const r of types) by.set(r.value, [...(by.get(r.value) ?? []), r])
    return [...by.entries()]
      .map(([v, rows]) => ({ value: v, rows, order: Math.min(...rows.map((r) => r.sort_order)), active: rows.some((r) => r.is_active) }))
      .sort((a, b) => a.order - b.order || a.value.localeCompare(b.value, 'ar'))
  }, [types])
  const shown = values.filter((v) => !search.trim() || v.value.includes(search.trim()))
  const run = async (f: () => PromiseLike<{ error: unknown }>) => {
    const { error } = await f()
    if (error) toastError(error)
    return !error
  }
  // one order for the type everywhere it shows
  const moveTo = async (from: number, to: number) => {
    if (from === to || to < 0 || to >= values.length) return
    const order = [...values]
    const [x] = order.splice(from, 1)
    order.splice(to, 0, x)
    for (const [k, v] of order.entries()) {
      const ids = v.rows.filter((r) => r.sort_order !== (k + 1) * 10).map((r) => r.id)
      if (ids.length && !(await run(() => supabase.from('lookups').update({ sort_order: (k + 1) * 10 }).in('id', ids)))) break
    }
    onChange()
  }
  const toggle = async (v: (typeof values)[number], event: string) => {
    const row = v.rows.find((r) => r.parent === event)
    if (row) {
      if (v.rows.length === 1) return toast.error('ده آخر حدث للنوع ده. لو عايز تمسحه خالص استخدم القلم.')
      await run(() => supabase.from('lookups').delete().eq('id', row.id))
    } else {
      const general = v.rows.find((r) => !r.parent)
      // a type with no event yet just moves under the first one picked
      if (general) await run(() => supabase.from('lookups').update({ parent: event }).eq('id', general.id))
      else await run(() => supabase.from('lookups').insert({ list: 'نوع الحدث', value: v.value, parent: event, sort_order: v.order, is_active: v.active }))
    }
    onChange()
  }
  const add = async () => {
    const v = value.trim()
    if (!v) return
    if (values.some((x) => x.value === v)) return toast.error('النوع ده موجود. دوّر عليه وعلّم الأحداث جنبه.')
    const sort = (values.length + 1) * 10
    const rows = (pick.length ? pick : [null]).map((parent) => ({ list: 'نوع الحدث', value: v, parent, sort_order: sort }))
    if (await run(() => supabase.from('lookups').insert(rows))) {
      setValue('')
      setPick([])
      toast.success('اتضاف')
      onChange()
    }
  }
  return (
    <div className="space-y-3">
      <Card className="space-y-2">
        <p className="text-sm font-bold">نوع جديد</p>
        <div className="flex flex-wrap gap-2">
          <Input className="min-w-48 flex-1" value={value} onChange={(e) => setValue(e.target.value)} placeholder="اسم النوع (مادة أو نوع نشاط)" onKeyDown={(e) => e.key === 'Enter' && add()} />
          <Button onClick={add} disabled={!value.trim()}><Plus className="size-4" /> إضافة</Button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className="text-xs text-muted">تحت:</span>
          {events.map((e) => (
            <button key={e} type="button" onClick={() => setPick((x) => (x.includes(e) ? x.filter((y) => y !== e) : [...x, e]))} className={clsx('rounded-full px-2.5 py-0.5 text-xs', pick.includes(e) ? 'bg-brand-700 text-white' : 'bg-white ring-1 ring-line')}>
              {e}
            </button>
          ))}
        </div>
      </Card>
      <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`دوّر في ${values.length} نوع`} />
      <Card className="divide-y divide-line p-0">
        {shown.map((v) => {
          const i = values.indexOf(v)
          return (
            <div
              key={v.value}
              draggable={!search.trim()}
              onDragStart={() => setDragged(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragged !== null) moveTo(dragged, i)
                setDragged(null)
              }}
              className={clsx('flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2', !v.active && 'bg-gray-50', dragged === i && 'opacity-40', !search.trim() && 'cursor-grab')}
            >
              <div className="flex flex-col">
                <button onClick={() => moveTo(i, i - 1)} disabled={i === 0} className="text-muted disabled:opacity-30" aria-label="لفوق" title="لفوق"><ArrowUp className="size-4" /></button>
                <button onClick={() => moveTo(i, i + 1)} disabled={i === values.length - 1} className="text-muted disabled:opacity-30" aria-label="لتحت" title="لتحت"><ArrowDown className="size-4" /></button>
              </div>
              <span className={clsx('w-36 shrink-0 font-semibold', !v.active && 'text-muted line-through')}>{v.value}</span>
              <div className="flex min-w-0 flex-1 flex-wrap gap-1">
                {events.map((e) => {
                  const on = v.rows.some((r) => r.parent === e)
                  return (
                    <button key={e} type="button" onClick={() => toggle(v, e)} title={on ? `شيله من «${e}»` : `ضيفه تحت «${e}»`} className={clsx('rounded-full px-2 py-0.5 text-xs', on ? 'bg-brand-700 text-white' : 'text-muted ring-1 ring-line hover:bg-surface')}>
                      {e}
                    </button>
                  )
                })}
                {v.rows.some((r) => !r.parent) && <Badge>عام</Badge>}
              </div>
              <Button variant="ghost" size="sm" onClick={async () => { await run(() => supabase.from('lookups').update({ is_active: !v.active }).in('id', v.rows.map((r) => r.id))); onChange() }} title={v.active ? 'إخفاء من الاختيارات' : 'إظهار في الاختيارات'} aria-label="إخفاء أو إظهار">
                {v.active ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => onEdit(v.rows[0])} title="تغيير الاسم (في كل الأحداث) أو مسح" aria-label="تعديل">
                <Pencil className="size-4" />
              </Button>
            </div>
          )
        })}
        {!shown.length && <p className="px-4 py-3 text-sm text-muted">مفيش نوع بالاسم ده.</p>}
      </Card>
    </div>
  )
}

function EventTypes({ event, types, onEdit, onChange }: { event: string | null; types: Lookup[]; onEdit: (r: Lookup) => void; onChange: () => void }) {
  const [value, setValue] = useState('')
  const run = async (f: () => PromiseLike<{ error: unknown }>) => {
    const { error } = await f()
    if (error) toastError((error as { code?: string }).code === '23505' ? { message: 'النوع ده موجود تحت الحدث ده قبل كده' } : error)
    else onChange()
    return !error
  }
  const [dragged, setDragged] = useState<number | null>(null)
  const move = (i: number, dir: -1 | 1) => moveTo(i, i + dir)
  const moveTo = async (from: number, to: number) => {
    if (from === to || to < 0 || to >= types.length) return
    const order = [...types]
    const [x] = order.splice(from, 1)
    order.splice(to, 0, x)
    for (const [k, r] of order.entries()) {
      if (r.sort_order !== (k + 1) * 10 && !(await run(() => supabase.from('lookups').update({ sort_order: (k + 1) * 10 }).eq('id', r.id)))) return
    }
  }
  const add = async () => {
    if (!value.trim()) return
    const sort = Math.max(0, ...types.map((r) => r.sort_order)) + 10
    if (await run(() => supabase.from('lookups').insert({ list: 'نوع الحدث', value: value.trim(), parent: event, sort_order: sort }))) {
      setValue('')
      toast.success('اتضاف')
    }
  }
  return (
    <div className="space-y-2 bg-surface/60 px-4 py-3 sm:ps-12">
      {!types.length && <p className="text-xs text-muted">مفيش أنواع تحت «{event}».</p>}
      {types.map((r, i) => (
        <div
          key={r.id}
          draggable
          onDragStart={() => setDragged(i)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => {
            if (dragged !== null) moveTo(dragged, i)
            setDragged(null)
          }}
          className={clsx('flex cursor-grab items-center gap-2 rounded-xl bg-white px-3 py-1.5 text-sm', !r.is_active && 'opacity-60', dragged === i && 'opacity-40')}
        >
          <GripVertical className="hidden size-4 shrink-0 text-muted lg:block" />
          <div className="flex">
            <button onClick={() => move(i, -1)} disabled={i === 0} className="text-muted disabled:opacity-30" aria-label="لفوق" title="لفوق"><ArrowUp className="size-4" /></button>
            <button onClick={() => move(i, 1)} disabled={i === types.length - 1} className="text-muted disabled:opacity-30" aria-label="لتحت" title="لتحت"><ArrowDown className="size-4" /></button>
          </div>
          <span className={clsx('flex-1 font-semibold', !r.is_active && 'line-through')}>{r.value}</span>
          <Button variant="ghost" size="sm" onClick={() => run(() => supabase.from('lookups').update({ is_active: !r.is_active }).eq('id', r.id))} title={r.is_active ? 'إخفاء من الاختيارات' : 'إظهار في الاختيارات'} aria-label="إخفاء أو إظهار">
            {r.is_active ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onEdit(r)} title="تعديل، نقل لحدث تاني، أو مسح" aria-label="تعديل">
            <Pencil className="size-4" />
          </Button>
        </div>
      ))}
      <div className="flex gap-2">
        <Input className="flex-1" value={value} onChange={(e) => setValue(e.target.value)} placeholder={event ? `نوع جديد تحت «${event}»` : 'نوع عام جديد'} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <Button variant="secondary" onClick={add} disabled={!value.trim()}><Plus className="size-4" /> إضافة</Button>
      </div>
    </div>
  )
}
