import { Plus, X } from 'lucide-react'
import { useMemo } from 'react'
import { Button, Card, Input, Select } from '@/components/ui'

/** One column the rows can be filtered on. `get` reads the value from a row. */
export interface FilterCol<T> {
  key: string
  label: string
  get: (r: T) => unknown
  type?: 'text' | 'number' | 'date' | 'yesno'
}
export interface Cond {
  key: string
  op: string
  value: string
}

const OPS: Record<NonNullable<FilterCol<unknown>['type']>, { value: string; label: string }[]> = {
  text: [
    { value: 'is', label: 'بالظبط' },
    { value: 'has', label: 'فيه' },
    { value: 'not', label: 'مش' },
    { value: 'empty', label: 'فاضي' },
    { value: 'filled', label: 'مش فاضي' },
  ],
  number: [
    { value: 'is', label: '=' },
    { value: 'gte', label: 'على الأقل' },
    { value: 'lte', label: 'على الأكتر' },
    { value: 'empty', label: 'فاضي' },
    { value: 'filled', label: 'مش فاضي' },
  ],
  date: [
    { value: 'gte', label: 'من' },
    { value: 'lte', label: 'لحد' },
    { value: 'is', label: 'يوم' },
    { value: 'month', label: 'شهر' },
    { value: 'empty', label: 'فاضي' },
    { value: 'filled', label: 'مش فاضي' },
  ],
  yesno: [
    { value: 'yes', label: 'آه' },
    { value: 'no', label: 'لأ' },
  ],
}
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']

const text = (v: unknown) => (v === null || v === undefined ? '' : Array.isArray(v) ? v.join('، ') : String(v)).trim()

function match(v: unknown, type: FilterCol<unknown>['type'], c: Cond) {
  const s = text(v)
  if (c.op === 'empty') return !s
  if (c.op === 'filled') return Boolean(s)
  if (type === 'yesno') return c.op === 'yes' ? Boolean(v) : !v
  if (!c.value.trim()) return true
  const want = c.value.trim()
  if (type === 'number') {
    if (!s) return false
    const n = Number(s)
    return c.op === 'gte' ? n >= Number(want) : c.op === 'lte' ? n <= Number(want) : n === Number(want)
  }
  if (type === 'date') {
    const d = s.slice(0, 10)
    if (!d) return false
    if (c.op === 'month') return Number(d.slice(5, 7)) === Number(want)
    return c.op === 'gte' ? d >= want : c.op === 'lte' ? d <= want : d === want
  }
  if (c.op === 'is') return s === want
  if (c.op === 'not') return !s.includes(want)
  return s.toLowerCase().includes(want.toLowerCase())
}

/** Rows that pass every condition. */
export function applyConds<T>(rows: T[], cols: FilterCol<T>[], conds: Cond[]): T[] {
  const live = conds.map((c) => ({ c, col: cols.find((x) => x.key === c.key) })).filter((x) => x.col)
  if (!live.length) return rows
  return rows.filter((r) => live.every(({ c, col }) => match(col!.get(r), col!.type ?? 'text', c)))
}

/** «فلتر بأي عمود»: add as many conditions as you like, each on any column. */
export function ColumnFilters<T>({ cols, rows, conds, onChange }: { cols: FilterCol<T>[]; rows: T[]; conds: Cond[]; onChange: (c: Cond[]) => void }) {
  // a column with few different values gets a list to pick from instead of typing
  const choices = useMemo(() => {
    const out = new Map<string, string[]>()
    for (const col of cols) {
      if ((col.type ?? 'text') !== 'text') continue
      const seen = new Set<string>()
      for (const r of rows) {
        const v = text(col.get(r))
        if (v) seen.add(v)
        if (seen.size > 40) break
      }
      if (seen.size && seen.size <= 40) out.set(col.key, [...seen].sort((a, b) => a.localeCompare(b, 'ar')))
    }
    return out
  }, [cols, rows])
  const set = (i: number, patch: Partial<Cond>) => onChange(conds.map((c, k) => (k === i ? { ...c, ...patch } : c)))
  return (
    <Card className="mb-3 space-y-2">
      <p className="text-sm font-bold">فلتر بأي عمود</p>
      {conds.map((c, i) => {
        const col = cols.find((x) => x.key === c.key) ?? cols[0]
        const type = col.type ?? 'text'
        const needsValue = !['empty', 'filled', 'yes', 'no'].includes(c.op)
        const pick = choices.get(col.key)
        return (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <div className="w-48">
              <Select
                value={c.key}
                onChange={(e) => {
                  const t = cols.find((x) => x.key === e.target.value)?.type ?? 'text'
                  set(i, { key: e.target.value, op: OPS[t][0].value, value: '' })
                }}
                options={cols.map((x) => ({ value: x.key, label: x.label }))}
                aria-label="العمود"
              />
            </div>
            <div className="w-32">
              <Select value={c.op} onChange={(e) => set(i, { op: e.target.value })} options={OPS[type]} aria-label="الشرط" />
            </div>
            {needsValue && (
              <div className="min-w-40 flex-1">
                {type === 'date' && c.op === 'month' ? (
                  <Select value={c.value} onChange={(e) => set(i, { value: e.target.value })} placeholder="الشهر" options={MONTHS.map((m, k) => ({ value: String(k + 1), label: m }))} aria-label="القيمة" />
                ) : type === 'date' ? (
                  <Input type="date" value={c.value} onChange={(e) => set(i, { value: e.target.value })} aria-label="القيمة" />
                ) : type === 'number' ? (
                  <Input type="number" value={c.value} onChange={(e) => set(i, { value: e.target.value })} aria-label="القيمة" />
                ) : pick && c.op === 'is' ? (
                  <Select value={c.value} onChange={(e) => set(i, { value: e.target.value })} placeholder="اختار..." options={pick} aria-label="القيمة" />
                ) : (
                  <Input value={c.value} onChange={(e) => set(i, { value: e.target.value })} list={pick ? `col-${col.key}` : undefined} placeholder="اكتب..." aria-label="القيمة" />
                )}
                {pick && <datalist id={`col-${col.key}`}>{pick.map((v) => <option key={v} value={v} />)}</datalist>}
              </div>
            )}
            <button type="button" onClick={() => onChange(conds.filter((_, k) => k !== i))} className="rounded-lg p-1.5 text-muted hover:bg-surface" aria-label="شيل الشرط" title="شيل الشرط">
              <X className="size-4" />
            </button>
          </div>
        )
      })}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => onChange([...conds, { key: cols[0].key, op: OPS[cols[0].type ?? 'text'][0].value, value: '' }])}>
          <Plus className="size-4" /> شرط
        </Button>
        {conds.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => onChange([])}>
            امسح الشروط
          </Button>
        )}
      </div>
      {conds.length > 1 && <p className="text-xs text-muted">لازم الصف يطابق كل الشروط مع بعض.</p>}
    </Card>
  )
}
