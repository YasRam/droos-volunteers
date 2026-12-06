import { AlertTriangle, HelpCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui'

type Ask = { text: string; danger: boolean; resolve: (ok: boolean) => void }
let show: ((a: Ask) => void) | null = null

/**
 * The site's own «are you sure?» instead of the browser's confirm(): `if (!(await ask('…'))) return`.
 * A message about deleting or removing gets a red button.
 */
export function ask(text: string, opts: { danger?: boolean } = {}): Promise<boolean> {
  const danger = opts.danger ?? /مسح|تمسح|امسح|تشيل|شيل|حذف|مفيش رجوع/.test(text)
  return new Promise((resolve) => {
    if (!show) return resolve(window.confirm(text))
    show({ text, danger, resolve })
  })
}

/** Mounted once at the root. */
export function ConfirmHost() {
  const [cur, setCur] = useState<Ask | null>(null)
  useEffect(() => {
    show = setCur
    return () => {
      show = null
    }
  }, [])
  useEffect(() => {
    if (!cur) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && done(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [cur]) // eslint-disable-line react-hooks/exhaustive-deps
  const done = (ok: boolean) => {
    cur?.resolve(ok)
    setCur(null)
  }
  if (!cur) return null
  const Icon = cur.danger ? AlertTriangle : HelpCircle
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={() => done(false)} role="presentation">
      <div role="alertdialog" aria-modal="true" aria-label="تأكيد" className="w-full rounded-t-2xl bg-white p-5 shadow-xl sm:max-w-md sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex gap-3">
          <span className={cur.danger ? 'grid size-10 shrink-0 place-items-center rounded-full bg-red-50 text-red-600' : 'grid size-10 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700'}>
            <Icon className="size-5" />
          </span>
          <p className="whitespace-pre-line pt-2 text-sm leading-6">{cur.text}</p>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => done(false)}>
            لأ، رجوع
          </Button>
          <Button autoFocus variant={cur.danger ? 'danger' : 'primary'} onClick={() => done(true)}>
            أيوه، متأكد
          </Button>
        </div>
      </div>
    </div>
  )
}
