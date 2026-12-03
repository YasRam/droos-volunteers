import { supabase } from './supabase'

const sent = new Set<string>()

/** Sends an error the person hit to «السجل ← أخطاء الموقع» (once per message per visit). */
export function reportError(error: unknown) {
  try {
    const e = error as { message?: string; stack?: string; reason?: unknown }
    const message = String(e?.message ?? e ?? 'خطأ').slice(0, 1000)
    if (!message || sent.has(message) || sent.size > 20) return
    sent.add(message)
    const version = (document.querySelector('script[type=module][src]') as HTMLScriptElement | null)?.src.split('/').pop() ?? ''
    void supabase.rpc('report_error', {
      p_message: message,
      p_stack: e?.stack ?? null,
      p_path: location.pathname + location.search,
      p_user_agent: navigator.userAgent,
      p_version: version,
    })
  } catch {
    // reporting must never break the page
  }
}

export function watchErrors() {
  window.addEventListener('error', (ev) => reportError(ev.error ?? ev.message))
  window.addEventListener('unhandledrejection', (ev) => reportError(ev.reason))
}
