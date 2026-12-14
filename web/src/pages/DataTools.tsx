import { useQueryClient } from '@tanstack/react-query'
import { Check, Download, FileSpreadsheet, Upload } from 'lucide-react'
import { lazy, Suspense, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button, Card, Select, Spinner, Tabs } from '@/components/ui'
import { downloadStudents } from '@/lib/studentExport'
import { useCurrentTerm, useGrades, useMarks } from '@/lib/students'
import { downloadStudentTemplate } from '@/lib/studentTemplate'
import { usePermissions } from '@/lib/auth'
import { cairoToday } from '@/lib/data'
import { downloadProblems, downloadTemplate, exportAll, exportKind, importColumns, readImport, type ImportKind, type ImportRead, type ParsedRow } from '@/lib/excel'
import { toastError } from '@/lib/errors'
import { checkImport, importCamps, importMeetings, importParticipations, importVolunteers, type ImportResult } from '@/lib/importer'

const StudentImport = lazy(() => import('@/pages/students/StudentImport'))

/** Excel, in the settings «البيانات والنسخ الاحتياطية» tab: one tab per kind, each with the same three buttons. */
export function DataSection() {
  return <DataCard />
}

function DataCard() {
  const { can } = usePermissions()
  const canExport = can('data.export')
  const canStudents = can('students.edit') && can('students.view_sensitive')
  const tabs = [
    ...(canExport || can('data.import')
      ? ([
          { value: 'volunteers', label: 'متطوعين' },
          { value: 'participations', label: 'المتابعة اليومية' },
          { value: 'meetings', label: 'اجتماعات وأيام عائلية' },
          { value: 'camps', label: 'كامبات' },
        ] as const)
      : []),
    ...((canExport && can('students.view_all')) || canStudents ? ([{ value: 'students', label: 'طلاب' }] as const) : []),
  ]
  const [tab, setTab] = useState<Tab>(tabs[0]?.value ?? 'volunteers')
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<'old' | 'template' | 'all' | null>(null)
  const term = useCurrentTerm()
  const grades = useGrades()
  const marks = useMarks()
  const [grade, setGrade] = useState('')
  const students = tab === 'students'
  const mayExport = students ? canExport && can('students.view_all') : canExport
  const mayUpload = students ? canStudents : can('data.import')

  const act = async (what: 'old' | 'template' | 'all', f: () => Promise<unknown>) => {
    setBusy(what)
    try {
      await f()
    } catch (e) {
      toastError(e)
    } finally {
      setBusy(null)
    }
  }
  const old = () =>
    act('old', async () => {
      const n = students ? await downloadStudents(term.data!, grade || undefined) : await exportKind(tab, cairoToday())
      toast.success(`اتنزّل ${n}`)
    })
  const template = () =>
    act('template', () => (students ? downloadStudentTemplate(grades.data ?? [], (marks.data ?? []).map((m) => m.code)) : downloadTemplate(tab)))
  const all = () =>
    act('all', async () => {
      const n = await exportAll(cairoToday())
      toast.success(`اتنزّل: ${n.volunteers} متطوع و${n.participations} مشاركة و${n.slots} حصة`)
    })

  if (!tabs.length) return null
  return (
    <Card>
      <Tabs
        value={tab}
        onChange={(k) => {
          setTab(k)
          setOpen(false)
        }}
        tabs={[...tabs]}
      />
      <div className="flex flex-wrap items-center gap-2">
        {mayExport && (
          <>
            {students && (
              <div className="w-32">
                <Select value={grade} onChange={(e) => setGrade(e.target.value)} placeholder="كل السنين" options={grades.data ?? []} aria-label="السنة" />
              </div>
            )}
            <Button variant="secondary" onClick={old} loading={busy === 'old'} disabled={students && !term.data}>
              <Download className="size-4" /> البيانات القديمة
            </Button>
          </>
        )}
        {mayUpload && (
          <Button variant={open ? 'primary' : 'secondary'} onClick={() => setOpen((o) => !o)}>
            <Upload className="size-4" /> رفع جديد
          </Button>
        )}
        <Button variant="secondary" onClick={template} loading={busy === 'template'} disabled={students && (!grades.data || !marks.data)}>
          <FileSpreadsheet className="size-4" /> النموذج
        </Button>
        {canExport && !students && (
          <Button variant="ghost" size="sm" className="ms-auto" onClick={all} loading={busy === 'all'}>
            <Download className="size-4" /> المتطوعين والمتابعة والجدول في ملف
          </Button>
        )}
      </div>
      <p className="mt-2 text-xs text-muted">
        {students ? (term.data ? `البيانات القديمة: طلاب ${term.data.name} وحضورهم. ` : 'مفيش ترم حالي. ') : 'البيانات القديمة بنفس أعمدة النموذج، فتقدر تصلّح فيها وترفعها تاني. '}
        {mayExport && <span className="text-amber-700">الملف فيه بيانات شخصية: متبعتهوش لحد.</span>}
      </p>
      {open && mayUpload && (
        <div className="mt-4 border-t border-line pt-4">
          {students ? (
            <Suspense fallback={<Spinner />}>
              <StudentImport />
            </Suspense>
          ) : (
            <UploadPanel key={tab} kind={tab} />
          )}
        </div>
      )}
    </Card>
  )
}

const KIND_LABEL: Record<ImportKind, string> = { volunteers: 'متطوعين', participations: 'مشاركات', meetings: 'اجتماعات', camps: 'كامبات' }
const IMPORTERS = { volunteers: importVolunteers, participations: importParticipations, meetings: importMeetings, camps: importCamps }
const KIND_HINT: Record<ImportKind, string> = {
  volunteers: 'المتطوع اللي رقمه القومي متسجل (أو اسمه وتليفونه مع بعض) بيتخطّى. نفس التليفون لأكتر من متطوع عادي.',
  participations: 'المشاركة المتسجلة قبل كده بتتخطّى.',
  meetings: 'كل حاضر بيتسجله مشاركة في المتابعة لوحده، والاجتماع المتسجل قبل كده بيتخطّى.',
  camps: 'الكامب بيتعمل لو مش موجود، وحضور كل واحد بيتأكد ويتسجل في ملفه.',
}

type Tab = ImportKind | 'students'

/** How a row is named in the lists of problems. */
function rowName(kind: ImportKind, v: Record<string, unknown>) {
  if (kind === 'meetings') return `${v.event ?? ''} ${v.committee ?? ''} ${v.meeting_date ?? ''}`.trim()
  if (kind === 'camps') return `${v.kind ?? ''} ${v.camp_date ?? ''}`.trim()
  if (kind === 'participations') return `${v.volunteer_name ?? v.volunteer_code ?? ''} · ${v.activity_date ?? ''} · ${v.event ?? ''}`
  return String(v.full_name_ar ?? '')
}

function UploadPanel({ kind }: { kind: ImportKind }) {
  const qc = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [checking, setChecking] = useState(false)
  const [fileName, setFileName] = useState('')
  const [rows, setRows] = useState<ParsedRow[] | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [heads, setHeads] = useState<Omit<ImportRead, 'rows'> | null>(null)
  // the rows of the last upload, to give back the ones that failed with their data
  const [sent, setSent] = useState<ParsedRow[]>([])

  const reset = () => {
    setRows(null)
    setResult(null)
    setHeads(null)
    setFileName('')
    if (input.current) input.current.value = ''
  }
  const pickFile = async (file?: File) => {
    if (!file) return
    setResult(null)
    if (!file.size) {
      // some in-app browsers hand the page an empty copy of the chosen file
      reset()
      toast.error('الملف وصل فاضي (0 بايت). افتح الموقع من Chrome أو Edge وارفعه من هناك.', { duration: 15000 })
      return
    }
    setFileName(file.name)
    setChecking(true)
    try {
      const r = await readImport(file, kind)
      // the whole file against itself and against the site, before anything is added
      setRows(await checkImport(kind, r.rows))
      setHeads({ missing: r.missing, unknown: r.unknown })
    } catch (e) {
      setRows(null)
      setHeads(null)
      toast.error(e instanceof Error ? e.message : 'الملف ده مش Excel مفهوم')
    } finally {
      setChecking(false)
      if (input.current) input.current.value = ''
    }
  }

  const valid = rows?.filter((r) => !r.errors.length && !r.skip) ?? []
  const invalid = rows?.filter((r) => r.errors.length) ?? []
  const skipped = rows?.filter((r) => !r.errors.length && r.skip) ?? []
  const warned = valid.filter((r) => r.warnings?.length)
  const report = () =>
    downloadProblems(
      kind,
      (rows ?? [])
        .filter((r) => r.errors.length || r.skip || r.warnings?.length)
        .map((r) => ({
          line: r.line,
          values: r.values,
          reason: [r.errors.length ? 'مش هيتضاف: ' + r.errors.join('، ') : '', r.skip ? 'هيتخطّى: ' + r.skip : '', r.warnings?.length ? 'تنبيه: ' + r.warnings.join('، ') : ''].filter(Boolean).join(' | '),
        })),
    ).catch(toastError)

  const run = async () => {
    setProgress(0)
    try {
      const r = await IMPORTERS[kind](valid, setProgress)
      r.skipped.unshift(...skipped.map((x) => ({ line: x.line, reason: x.skip! })))
      setResult(r)
      setSent(rows ?? [])
      setRows(null)
      qc.invalidateQueries()
      toast.success(`اتضاف ${r.inserted}`)
    } catch (e) {
      toastError(e)
    } finally {
      setProgress(null)
    }
  }

  return (
    <div>
      <ol className="mb-4 list-decimal space-y-1 ps-5 text-sm text-muted">
        <li>نزّل «النموذج» واملاه (فيه شيت تعليمات).</li>
        <li>ارفعه هنا. الشيت بيتراجع كله الأول (على نفسه وعلى اللي في الموقع)، وهتشوف الغلط والمكرر والتنبيهات بأرقام الصفوف قبل أي إضافة.</li>
        <li>
          اضغط «إضافة». {KIND_HINT[kind]}
        </li>
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button loading={checking} onClick={() => input.current?.click()}>
          <Upload className="size-4" /> {fileName ? 'ملف تاني' : 'ارفع الملف'}
        </Button>
        <input ref={input} type="file" accept=".xlsx" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
      </div>
      <p className="mt-2 text-xs text-muted">الأعمدة: {importColumns(kind).map((c) => c.header + (c.required ? ' *' : '')).join('، ')}</p>

      {rows && heads && (heads.unknown.length > 0 || heads.missing.length > 0) && (
        <div className="mt-4 space-y-1 rounded-xl bg-orange-50 p-3 text-xs text-orange-800">
          {heads.unknown.length > 0 && <p>أعمدة مش معروفة ومش هتترفع: {heads.unknown.join('، ')} (لو اسمها مكتوب غلط صلّحه زي النموذج)</p>}
          {heads.missing.length > 0 && <p>أعمدة مش موجودة في الملف (هتفضل فاضية): {heads.missing.join('، ')}</p>}
        </div>
      )}
      {rows && (
        <div className="mt-4 space-y-3 rounded-xl border border-line p-3">
          <p className="text-sm">
            <span className="font-semibold">{fileName}</span>: {rows.length} صف · <span className="font-bold text-emerald-700">{valid.length} هيتضاف</span>
            {invalid.length > 0 && <span className="font-bold text-red-600"> · {invalid.length} فيه غلط</span>}
            {skipped.length > 0 && <span className="text-muted"> · {skipped.length} هيتخطّى</span>}
            {warned.length > 0 && <span className="font-bold text-amber-700"> · {warned.length} فيه تنبيه</span>}
          </p>
          {invalid.length > 0 && (
            <Problems tone="red" title={`فيه غلط ومش هيتضافوا لحد ما يتصلحوا (${invalid.length})`} rows={invalid.map((r) => ({ line: r.line, name: rowName(kind, r.values), text: r.errors.join('، ') }))} open />
          )}
          {warned.length > 0 && (
            <Problems tone="amber" title={`هيتضافوا، بس راجعهم (${warned.length})`} rows={warned.map((r) => ({ line: r.line, name: rowName(kind, r.values), text: r.warnings!.join('، ') }))} open />
          )}
          {skipped.length > 0 && (
            <Problems tone="muted" title={`هيتخطّوا لأنهم موجودين (${skipped.length})`} rows={skipped.map((r) => ({ line: r.line, name: rowName(kind, r.values), text: r.skip! }))} />
          )}
          {(invalid.length > 0 || skipped.length > 0 || warned.length > 0) && (
            <Button size="sm" variant="secondary" onClick={report}>
              <Download className="size-4" /> نزّل المشاكل في ملف (بنفس أعمدة النموذج + المشكلة)
            </Button>
          )}
          {valid.length > 0 && (
            <div>
              <p className="text-xs text-muted">أول صفوف: {valid.slice(0, 3).map((r) => rowName(kind, r.values)).join(' — ')}</p>
              <Button className="mt-3" onClick={run} loading={progress !== null}>
                {progress !== null ? `بيضيف ${progress} من ${valid.length}` : `إضافة ${valid.length} ${KIND_LABEL[kind]}`}
              </Button>
              {invalid.length > 0 && <p className="mt-1 text-xs text-muted">اللي فيه غلط مش هيتضاف. صلّحه في الشيت وارفعه تاني: اللي اتضاف هيتخطّى لوحده.</p>}
            </div>
          )}
        </div>
      )}

      {result && (
        <div className="mt-4 space-y-2 rounded-xl bg-surface p-3 text-sm">
          <p className="flex items-center gap-1.5 font-bold text-emerald-700">
            <Check className="size-4" /> اتضاف {result.inserted}
          </p>
          {result.skipped.length > 0 && (
            <details>
              <summary className="cursor-pointer text-muted">اتخطّى {result.skipped.length} لأنهم متسجلين قبل كده</summary>
              <ul className="mt-1 max-h-40 overflow-y-auto text-xs">
                {result.skipped.map((s) => (
                  <li key={s.line}>
                    صف {s.line}: {s.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {(result.warnings?.length ?? 0) > 0 && (
            <details open>
              <summary className="cursor-pointer text-amber-700">{result.warnings!.length} اتسجلوا ناقصين حاجة</summary>
              <ul className="mt-1 max-h-40 overflow-y-auto text-xs">
                {result.warnings!.map((w, i) => (
                  <li key={i}>
                    صف {w.line}: {w.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {(result.failed.length > 0 || sent.some((r) => r.errors.length)) && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                downloadProblems(kind, [
                  ...sent.filter((r) => r.errors.length).map((r) => ({ line: r.line, values: r.values, reason: r.errors.join('، ') })),
                  ...result.failed.map((f) => ({ line: f.line, values: sent.find((r) => r.line === f.line)?.values ?? {}, reason: f.reason })),
                ]).catch(toastError)
              }
            >
              <Download className="size-4" /> نزّل اللي مدخلش (مع السبب) عشان تصلّحه
            </Button>
          )}
          {sent.some((r) => r.errors.length) && (
            <p className="text-xs text-red-700">{sent.filter((r) => r.errors.length).length} صف مترفعش لأن فيه غلط في البيانات</p>
          )}
          {result.failed.length > 0 && (
            <div className="text-xs text-red-700">
              <p className="font-semibold">{result.failed.length} فيهم مشكلة:</p>
              <ul className="max-h-40 overflow-y-auto">
                {result.failed.map((f) => (
                  <li key={f.line}>
                    صف {f.line}: {f.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Problems({ tone, title, rows, open }: { tone: 'red' | 'amber' | 'muted'; title: string; rows: { line: number; name: string; text: string }[]; open?: boolean }) {
  const color = { red: 'text-red-700', amber: 'text-amber-800', muted: 'text-muted' }[tone]
  return (
    <details open={open} className={`rounded-lg bg-surface px-3 py-2 text-sm ${color}`}>
      <summary className="cursor-pointer font-semibold">{title}</summary>
      <ul className="mt-1 max-h-60 space-y-0.5 overflow-y-auto text-xs">
        {rows.slice(0, 300).map((r) => (
          <li key={r.line}>
            صف {r.line}{r.name ? ` (${r.name})` : ''}: {r.text}
          </li>
        ))}
        {rows.length > 300 && <li>... و{rows.length - 300} كمان في ملف المشاكل</li>}
      </ul>
    </details>
  )
}
