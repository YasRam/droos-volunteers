import OrgCard, { type OrgPublic } from '@/components/OrgCard'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button, Card, Field, Input, Spinner, Textarea } from '@/components/ui'
import { toastError } from '@/lib/errors'
import { sdb } from '@/lib/students'

type Org = { name: string; about: string | null; address: string | null; map_link: string | null; phone: string | null; whatsapp: string | null; facebook: string | null; hours: string | null }
const FIELDS: { key: keyof Org; label: string; hint?: string; long?: boolean; ltr?: boolean }[] = [
  { key: 'name', label: 'الاسم' },
  { key: 'about', label: 'عن النشاط', long: true },
  { key: 'hours', label: 'المواعيد', hint: 'زي: السبت والتلات من 4 لـ 8', long: true },
  { key: 'address', label: 'العنوان' },
  { key: 'map_link', label: 'لينك الخريطة', hint: 'من Google Maps ← مشاركة', ltr: true },
  { key: 'phone', label: 'تليفون', ltr: true },
  { key: 'whatsapp', label: 'رقم واتساب', hint: 'بيفتح محادثة مع النشاط', ltr: true },
  { key: 'facebook', label: 'صفحة فيسبوك', ltr: true },
]

/** What the families see under «عن النشاط» in their page. */
export default function OrgInfoEditor() {
  const qc = useQueryClient()
  const q = useQuery({
    queryKey: ['org-info'],
    queryFn: async () => {
      const { data, error } = await sdb().from('org_info').select('*').single()
      if (error) throw error
      return data as Org
    },
  })
  const [v, setV] = useState<Org | null>(null)
  useEffect(() => {
    if (q.data) setV(q.data)
  }, [q.data])
  const save = useMutation({
    mutationFn: async () => {
      const clean = Object.fromEntries(Object.entries(v!).map(([k, x]) => [k, typeof x === 'string' ? x.trim() || null : x]))
      if (!clean.name) throw { message: 'الاسم مطلوب' }
      const { error } = await sdb().from('org_info').update(clean).eq('id', true)
      if (error) throw error
    },
    onSuccess: () => {
      toast.success('اتحفظت')
      void qc.invalidateQueries({ queryKey: ['org-info'] })
    },
    onError: toastError,
  })
  if (!v) return <Spinner />
  return (
    <div className="grid gap-4 xl:grid-cols-2">
    <Card className="max-w-2xl space-y-3">
      <p className="text-sm text-muted">
        البيانات دي بتظهر لأولياء الأمور والطلاب في «صفحة الأسرة» (لما يدخلوا بحسابهم)، في آخر الصفحة تحت كارت «عن النشاط». المعاينة تحت بتتغير وانت بتكتب.
      </p>
      {FIELDS.map((f) => (
        <Field key={f.key} label={f.label} hint={f.hint}>
          {f.long ? (
            <Textarea rows={3} value={v[f.key] ?? ''} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />
          ) : (
            <Input dir={f.ltr ? 'ltr' : undefined} value={v[f.key] ?? ''} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />
          )}
        </Field>
      ))}
      <Button loading={save.isPending} onClick={() => save.mutate()}>
        احفظ
      </Button>
    </Card>
    <div className="max-w-2xl">
      <p className="mb-2 text-sm font-bold">معاينة: كده هتظهر في صفحة الأسرة</p>
      <OrgCard org={{ ...v, name: v.name || 'اسم النشاط' } as OrgPublic} />
    </div>
    </div>
  )
}
