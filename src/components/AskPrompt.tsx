import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePopup } from '../lib/ask'

const LEAVE_MS = 180
/** Going to another screen this soon after a message appears is part of what it's about (saved, then back to the list). */
const SETTLE_MS = 700

/** The popup behind `ask()` and `tell()`, in the middle of the screen, over any sheet and the lock screen. */
export function AskPrompt() {
  const q = usePopup()
  /** Stays on screen a moment after the answer, to fade out. */
  const [shown, setShown] = useState(q)
  if (q && q !== shown) setShown(q)
  const cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (q) return
    const t = setTimeout(() => setShown(null), LEAVE_MS)
    return () => clearTimeout(t)
  }, [q])
  useEffect(() => {
    if (!q) return
    const before = document.activeElement as HTMLElement | null
    cancel.current?.focus({ preventScroll: true })
    const no = () => q.answer(false)
    const since = Date.now()
    const onLeave = () => {
      if (q.yes || Date.now() - since > SETTLE_MS) no()
    }
    // Before the sheet underneath hears it, so Escape closes only this.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      no()
    }
    window.addEventListener('keydown', onKey, true)
    // Going back to another screen is a no, and closes a message.
    window.addEventListener('hashchange', onLeave)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('hashchange', onLeave)
      before?.focus?.({ preventScroll: true })
    }
  }, [q])
  if (!shown) return null
  const leaving = !q
  const choice = 'block w-full border-t border-slate-300/70 px-5 py-4 text-center text-base outline-none active:bg-slate-500/20 focus-visible:bg-slate-500/15 dark:border-white/10'
  return createPortal(
    <div
      inert={leaving}
      className={`fixed inset-0 z-[80] grid place-items-center bg-black/60 px-10 ${leaving ? 'pointer-events-none animate-[ask-fade-out_0.18s_ease-in_forwards]' : 'animate-[fade-in_0.2s_ease-out]'}`}
      onClick={() => q?.answer(false)}
    >
      <div
        role={leaving ? undefined : 'dialog'}
        aria-modal="true"
        aria-label={shown.title}
        onClick={(e) => e.stopPropagation()}
        className={`glass-sheet w-full max-w-[18rem] overflow-hidden rounded-[1.75rem] text-center shadow-xl ring-1 ring-white/60 dark:ring-white/10 ${leaving ? 'animate-[ask-out_0.18s_ease-in_forwards]' : 'animate-[ask-in_0.28s_cubic-bezier(0.2,0.9,0.3,1.2)]'}`}
      >
        <div className="max-h-[60dvh] overflow-y-auto px-6 pb-7 pt-8">
          <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{shown.title}</h2>
          {shown.text && <p className="mt-2 text-[0.95rem] leading-snug whitespace-pre-line [overflow-wrap:anywhere] text-slate-600 dark:text-slate-200">{shown.text}</p>}
        </div>
        {shown.yes && <button type="button" onClick={() => q?.answer(true)} className={`${choice} font-bold`}>{shown.yes}</button>}
        <button ref={cancel} type="button" onClick={() => q?.answer(false)} className={`${choice} ${shown.yes ? '' : 'font-bold'}`}>{shown.yes ? 'Cancel' : 'OK'}</button>
      </div>
    </div>,
    document.body,
  )
}
