import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react'
import { dismissToast, useToasts } from '../lib/toast'

const ICON = { info: Info, success: CircleCheck, warning: TriangleAlert, error: CircleAlert }
const TONE = {
  info: 'text-slate-500',
  success: 'text-emerald-600 dark:text-emerald-400',
  warning: 'text-amber-600 dark:text-amber-400',
  error: 'text-rose-600 dark:text-rose-400',
}

export function Toaster() {
  const toasts = useToasts()
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 px-4 pt-[max(env(safe-area-inset-top),0.75rem)]">
      {toasts.map((t) => {
        const Icon = ICON[t.tone]
        return (
          <div key={t.id} role="status" className="pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-2xl bg-white px-4 py-3 text-sm shadow-lg ring-1 ring-slate-900/10 dark:bg-slate-800 dark:ring-white/10">
            <Icon size={18} className={`mt-0.5 shrink-0 ${TONE[t.tone]}`} />
            <p className="flex-1">{t.message}</p>
            <button aria-label="Dismiss" onClick={() => dismissToast(t.id)} className="-m-1 rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700">
              <X size={16} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
