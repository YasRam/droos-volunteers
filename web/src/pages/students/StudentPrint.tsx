import { useQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { Button, Empty, Spinner } from '@/components/ui'
import { ageFrom, fmtDate } from '@/lib/data'
import { sdb, useCurrentTerm } from '@/lib/students'
import { Row, Section, Sign } from '@/pages/VolunteerForm'

type R = Record<string, unknown>
const d = (x: unknown) => (x ? fmtDate(String(x)) : '')

/** استمارة بيانات الطالب: the same details as the paper form, laid out for one A4 page. */
export default function StudentPrint() {
  const { id } = useParams()
  const term = useCurrentTerm()
  const q = useQuery({
    queryKey: ['students', 'print', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data: s, error } = await sdb().from('students').select('*').eq('id', id!).single()
      if (error) throw error
      const [g, p, ph, en, ap] = await Promise.all([
        s.guardian_id ? sdb().from('guardians').select('*').eq('id', s.guardian_id).maybeSingle() : Promise.resolve({ data: null }),
        sdb().from('student_private').select('*').eq('student_id', id!).maybeSingle(),
        sdb().from('phones').select('number, label, is_whatsapp').eq('student_id', id!).order('sort_order'),
        sdb().from('enrollments').select('grade, status, term_id').eq('student_id', id!),
        sdb().from('applications').select('status, papers, carnet_given, term_id, is_new').eq('student_id', id!),
      ])
      return { s: s as R, g: (g.data ?? {}) as R, p: (p.data ?? {}) as R, phones: (ph.data ?? []) as R[], en: (en.data ?? []) as R[], ap: (ap.data ?? []) as R[] }
    },
  })
  if (q.isLoading || term.isLoading) return <Spinner />
  if (!q.data) return <Empty title="مش متاح" />
  const { s, g, p, phones, en, ap } = q.data
  const cur = en.find((e) => e.term_id === term.data?.id) ?? en[0]
  const app = ap.find((a) => a.term_id === term.data?.id) ?? ap[0]
  const age = ageFrom(s.birth_date as string | null)

  return (
    <div className="mx-auto max-w-[210mm]">
      <div className="mb-4 flex flex-wrap gap-2 print:hidden">
        <Button onClick={() => window.print()}>
          <Printer className="size-4" /> اطبع
        </Button>
        <p className="w-full text-xs text-muted">بتطلع صفحة A4 من غير القايمة. الخانات الفاضية بتتملي بالإيد.</p>
      </div>
      <article className="rounded-2xl bg-white p-6 text-[13px] leading-6 ring-1 ring-line print:rounded-none print:p-0 print:ring-0">
        <header className="flex items-center justify-between gap-4 border-b-2 border-brand-700 pb-3">
          <img src={`${import.meta.env.BASE_URL}logo-mark.png`} alt="" className="h-20 w-auto shrink-0 object-contain" />
          <div className="flex-1 text-center">
            <p className="text-xs text-muted">نشاط دروس التقوية · جمعية رسالة للأعمال الخيرية · فرع إسكندرية</p>
            <h1 className="text-xl font-bold">استمارة بيانات طالب</h1>
            <p className="mt-1 text-xs text-muted">
              {term.data?.name}
              {s.carnet_no ? <> · كارنيه <b className="ltr">{String(s.carnet_no)}</b></> : null} · اتطبعت {fmtDate(new Date().toISOString())}
            </p>
          </div>
          <img src={`${import.meta.env.BASE_URL}resala.png`} alt="" className="h-12 w-auto shrink-0 object-contain" />
        </header>

        <Section title="بيانات الطالب">
          <Row label="الاسم" value={s.full_name} wide />
          <Row label="الرقم القومي" value={p.national_id} ltr />
          <Row label="تاريخ الميلاد" value={[d(s.birth_date), age != null ? `${age} سنة` : ''].filter(Boolean).join(' · ')} />
          <Row label="النوع" value={s.gender} />
          <Row label="السنة الدراسية" value={cur?.grade} />
          <Row label="المدرسة" value={s.school} />
          <Row label="مواعيد المدرسة" value={s.school_shift} />
          <Row label="العنوان" value={p.address} wide />
        </Section>

        <Section title="ولي الأمر">
          <Row label="الاسم" value={g.full_name} />
          <Row label="صلة القرابة" value={g.relation} />
          <Row label="الرقم القومي" value={g.national_id} ltr />
          <Row label="البطاقة سارية حتى" value={d(g.id_valid_until)} />
          <Row label="الوظيفة" value={g.job} />
          <Row label="التليفون" value={g.phone} ltr />
        </Section>

        <Section title="الأب والأم">
          <Row label="اسم الأب" value={p.father_name} />
          <Row label="وظيفة الأب" value={p.father_job} />
          <Row label="الرقم القومي للأب" value={p.father_national_id} ltr />
          <Row label="تليفون الأب" value={p.father_phone} ltr />
          <Row label="اسم الأم" value={p.mother_name} />
          <Row label="وظيفة الأم" value={p.mother_job} />
          <Row label="الرقم القومي للأم" value={p.mother_national_id} ltr />
          <Row label="تليفون الأم" value={p.mother_phone} ltr />
        </Section>

        <Section title="الأسرة والتواصل">
          <Row label="عدد أفراد البيت" value={p.household_size} />
          <Row label="أبناء أقل من 5" value={p.kids_under_5} />
          <Row label="من 5 لـ 10" value={p.kids_5_to_10} />
          <Row label="ولاد أكبر من 10" value={p.boys_over_10} />
          <Row label="بنات أكبر من 10" value={p.girls_over_10} />
          {phones.map((x, i) => (
            <Row key={i} label={String(x.label ?? `تليفون ${i + 1}`)} value={`${x.number}${x.is_whatsapp ? ' (واتساب)' : ''}`} ltr />
          ))}
          <Row label="ملاحظات هامة" value={p.important_notes} wide />
        </Section>

        <Section title="القبول">
          <Row label="الحالة" value={app?.status} />
          <Row label="مستجد / مقيد" value={app ? (app.is_new ? 'مستجد' : 'مقيد') : ''} />
          <Row label="الورق" value={app?.papers} />
          <Row label="الكارنيه" value={app?.carnet_given ? 'اتسلّم' : ''} />
        </Section>

        <section className="mt-5 break-inside-avoid">
          <p className="text-[12px]">
            أقر أنا ولي الأمر إن البيانات دي صحيحة، وإني قريت قواعد نشاط دروس التقوية للطلاب وموافق عليها.
          </p>
          <div className="mt-8 grid grid-cols-2 gap-10 text-[12px]">
            <Sign label="إمضاء ولي الأمر" />
            <Sign label="المسئول من النشاط" />
          </div>
        </section>
      </article>
    </div>
  )
}
