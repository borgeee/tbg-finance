import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useQuestion } from '../lib/ask'
import { btnPrimary, btnSecondary } from './ui'

/** The popup behind `ask()`, in the middle of the screen, over any sheet and the lock screen. */
export function AskPrompt() {
  const q = useQuestion()
  const cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!q) return
    const before = document.activeElement as HTMLElement | null
    cancel.current?.focus()
    const no = () => q.answer(false)
    // Before the sheet underneath hears it, so Escape closes only this.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      no()
    }
    window.addEventListener('keydown', onKey, true)
    // Going back to another screen is a no.
    window.addEventListener('hashchange', no)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('hashchange', no)
      before?.focus?.({ preventScroll: true })
    }
  }, [q])
  if (!q) return null
  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/60 px-6 backdrop-blur-[2px] animate-[fade-in_0.15s_ease-out]" onClick={() => q.answer(false)}>
      <div role="dialog" aria-modal="true" aria-label={q.title} onClick={(e) => e.stopPropagation()} className="glass-sheet w-full max-w-sm rounded-3xl p-5 shadow-xl ring-1 ring-white/60 dark:ring-white/10">
        <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{q.title}</h2>
        {q.text && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{q.text}</p>}
        <div className="mt-5 flex gap-2">
          <button ref={cancel} type="button" onClick={() => q.answer(false)} className={`${btnSecondary} flex-1`}>Cancel</button>
          <button type="button" onClick={() => q.answer(true)} className={`${btnPrimary} flex-1 !bg-rose-600 hover:!bg-rose-700`}>{q.yes}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
