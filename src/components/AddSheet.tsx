import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChevronRight } from 'lucide-react'
import { closeChooser, useChoosingType } from '../lib/addType'
import { navigate } from '../lib/router'

const LEAVE_MS = 200

const TYPES = [
  { type: 'expense', label: 'Expense', Icon: ArrowUpRight, color: 'text-rose-600 dark:text-rose-300' },
  { type: 'transfer', label: 'Transfer', Icon: ArrowLeftRight, color: 'text-accent' },
  { type: 'income', label: 'Income', Icon: ArrowDownLeft, color: 'text-emerald-700 dark:text-emerald-300' },
]

/** Slides up from the bottom to ask what to add, then opens that form. */
export function AddSheet() {
  const open = useChoosingType()
  /** Stays a moment after closing, to slide away. */
  const [shown, setShown] = useState(open)
  if (open && !shown) setShown(true)
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) {
      const t = setTimeout(() => setShown(false), LEAVE_MS)
      return () => clearTimeout(t)
    }
    first.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeChooser()
    window.addEventListener('keydown', onKey)
    // Going to another screen closes it.
    window.addEventListener('hashchange', closeChooser)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('hashchange', closeChooser)
    }
  }, [open])
  if (!shown) return null
  return createPortal(
    <div
      inert={!open}
      onClick={closeChooser}
      className={`fixed inset-0 z-50 flex items-end justify-center bg-black/60 ${open ? 'animate-[fade-in_0.2s_ease-out]' : 'pointer-events-none animate-[ask-fade-out_0.2s_ease-in_forwards]'}`}
    >
      <div
        role={open ? 'dialog' : undefined}
        aria-modal="true"
        aria-label="Select transaction"
        onClick={(e) => e.stopPropagation()}
        className={`glass-sheet w-full max-w-lg rounded-t-3xl p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] shadow-xl ring-1 ring-white/60 dark:ring-white/10 ${open ? 'animate-[sheet-in_0.32s_cubic-bezier(0.2,0.8,0.2,1)]' : 'animate-[sheet-out_0.2s_ease-in_forwards]'}`}
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700" />
        <h2 className="mb-2 text-lg font-semibold">Select transaction</h2>
        <div className="divide-y divide-slate-200 dark:divide-white/10">
          {TYPES.map(({ type, label, Icon, color }, i) => (
            <button
              key={type}
              ref={i === 0 ? first : undefined}
              type="button"
              onClick={() => {
                closeChooser()
                navigate(`/add/${type}`)
              }}
              className="flex w-full items-center gap-4 py-4 text-left outline-none active:bg-slate-500/10 focus-visible:bg-slate-500/10"
            >
              <Icon size={24} className={`shrink-0 ${color}`} />
              <span className="min-w-0 flex-1 font-semibold">{label}</span>
              <ChevronRight size={18} className="shrink-0 text-slate-400" />
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  )
}
