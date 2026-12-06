import { Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Input } from '@/components/ui'
import { useVolunteers, type VolunteerWithStats } from '@/lib/data'

/** Type-ahead over the volunteers the user can see. */
export function VolunteerSearch({ onPick, exclude = [], placeholder = 'دوّر بالاسم أو الكود أو التليفون' }: { onPick: (v: VolunteerWithStats) => void; exclude?: string[]; placeholder?: string }) {
  const vols = useVolunteers()
  const [q, setQ] = useState('')
  const matches = useMemo(() => {
    const s = q.trim()
    if (!s) return []
    return (vols.data ?? [])
      .filter((v) => !exclude.includes(v.id) && (v.full_name_ar.includes(s) || v.code.includes(s.toUpperCase()) || v.phone?.includes(s)))
      .slice(0, 8)
  }, [q, vols.data, exclude])
  return (
    <div className="relative">
      <Search className="absolute start-3 top-2.5 size-5 text-muted" />
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} className="ps-10" />
      {matches.length > 0 && (
        <div className="absolute inset-x-0 top-11 z-30 overflow-hidden rounded-xl border border-line bg-white shadow-lg">
          {matches.map((v) => (
            <button
              type="button"
              key={v.id}
              onClick={() => {
                onPick(v)
                setQ('')
              }}
              className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start hover:bg-surface"
            >
              <span className="truncate text-sm font-semibold">{v.full_name_ar}</span>
              <span className="ltr shrink-0 text-xs text-muted">{v.code}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** One volunteer (or none). */
export function VolunteerSelect({ value, onChange, disabled }: { value: string | null | undefined; onChange: (id: string | null) => void; disabled?: boolean }) {
  const vols = useVolunteers()
  const picked = value ? vols.data?.find((v) => v.id === value) : null
  if (value)
    return (
      <div className="flex h-10 items-center justify-between gap-2 rounded-xl border border-line bg-white px-3">
        <span className="truncate text-sm font-semibold">{picked?.full_name_ar ?? '…'}</span>
        {!disabled && (
          <button type="button" onClick={() => onChange(null)} className="rounded-lg p-1 text-muted hover:bg-surface" aria-label="شيل">
            <X className="size-4" />
          </button>
        )}
      </div>
    )
  return disabled ? <div className="flex h-10 items-center rounded-xl border border-line bg-gray-50 px-3 text-sm text-muted">—</div> : <VolunteerSearch onPick={(v) => onChange(v.id)} />
}

/** Several volunteers, shown as removable chips. */
export function VolunteerChips({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const vols = useVolunteers()
  const name = (id: string) => vols.data?.find((v) => v.id === id)?.full_name_ar ?? '…'
  return (
    <div className="space-y-2">
      <VolunteerSearch onPick={(v) => onChange([...value, v.id])} exclude={value} />
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((id) => (
            <span key={id} className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-1 ps-3 pe-1 text-sm font-semibold text-brand-800">
              {name(id)}
              <button type="button" onClick={() => onChange(value.filter((x) => x !== id))} className="rounded-full p-0.5 hover:bg-brand-100" aria-label="شيل">
                <X className="size-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

/** A kept list of volunteers: one per row, grouped by main committee, with the phone beside each name. */
export function VolunteerRowsByCommittee({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const vols = useVolunteers()
  const groups = useMemo(() => {
    const byId = new Map((vols.data ?? []).map((v) => [v.id, v]))
    const out = new Map<string, VolunteerWithStats[]>()
    for (const id of value) {
      const v = byId.get(id)
      if (!v) continue
      const c = v.main_committee || 'من غير لجنة'
      out.set(c, [...(out.get(c) ?? []), v])
    }
    return [...out.entries()]
      .sort((a, b) => a[0].localeCompare(b[0], 'ar'))
      .map(([c, list]) => [c, list.sort((x, y) => x.full_name_ar.localeCompare(y.full_name_ar, 'ar'))] as const)
  }, [value, vols.data])
  return (
    <div className="space-y-3">
      <VolunteerSearch onPick={(v) => onChange([...value, v.id])} exclude={value} placeholder="ضيف متطوع: دوّر بالاسم أو الكود أو التليفون" />
      {groups.length === 0 && <p className="text-sm text-muted">القايمة فاضية.</p>}
      {groups.map(([committee, list]) => (
        <div key={committee} className="overflow-hidden rounded-xl ring-1 ring-line">
          <p className="flex items-center justify-between bg-surface px-3 py-1.5 text-sm font-bold">
            {committee} <span className="text-xs font-normal text-muted">{list.length}</span>
          </p>
          <ul className="divide-y divide-line">
            {list.map((v) => (
              <li key={v.id} className="flex items-center gap-3 px-3 py-1.5 text-sm">
                <span className="flex-1 font-semibold">{v.full_name_ar}</span>
                <span className="ltr text-xs text-muted">{v.phone}</span>
                <button type="button" onClick={() => onChange(value.filter((x) => x !== v.id))} className="rounded-lg p-1 text-muted hover:bg-red-50 hover:text-red-600" aria-label={`شيل ${v.full_name_ar}`} title="شيله من القايمة">
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {value.length > 0 && <p className="text-xs text-muted">الإجمالي: {value.length}</p>}
    </div>
  )
}
