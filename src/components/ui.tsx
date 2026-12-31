import { createPortal } from 'react-dom'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { currentMonth, monthLabel, shiftMonth, shortMonthLabel } from '../lib/dates'
import { goBack } from '../lib/router'

export const inputCls =
  'glass-tile w-full rounded-xl px-3 py-2.5 text-base outline-none ring-1 ring-white/60 placeholder:text-slate-400 focus:ring-2 focus:ring-accent dark:ring-white/10'
// Button labels stay on one line, so keep them short enough for two side by side on a 360px phone.
export const btnPrimary =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-primary px-4 py-3 font-semibold text-white shadow-sm hover:bg-primary-hover active:scale-[.98] disabled:opacity-50'
export const btnSecondary =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-slate-100 px-4 py-3 font-medium hover:bg-slate-200 active:scale-[.98] dark:bg-slate-800 dark:hover:bg-slate-700'
export const btnDanger =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-3 font-medium text-rose-600 hover:bg-rose-50 active:scale-[.98] dark:text-rose-400 dark:hover:bg-rose-950/40'

export function Header({ title, back, right }: { title: string; back?: string; right?: ReactNode }) {
  return (
    <header className="glass-bar sticky top-0 z-20 mb-4 flex items-center gap-1 border-b border-white/60 px-4 pb-3 pt-[max(env(safe-area-inset-top),1rem)] dark:border-white/10">
      {back !== undefined && (
        <button aria-label="Back" onClick={() => goBack(back)} className="-ml-2 rounded-full p-2 hover:bg-slate-200 dark:hover:bg-slate-800">
          <ArrowLeft size={22} />
        </button>
      )}
      <h1 className="flex-1 text-xl font-semibold tracking-tight">{title}</h1>
      {right}
    </header>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <section className={`glass rounded-2xl ring-1 ring-white/60 dark:ring-white/10 ${className}`}>
      {children}
    </section>
  )
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between px-1 pb-2">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{children}</h2>
      {action}
    </div>
  )
}

/** The month you're viewing. The arrows go one month at a time; tapping its name jumps to any month. */
export function MonthPicker({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const [open, setOpen] = useState(false)
  const [year, setYear] = useState(Number(month.slice(0, 4)))
  const pick = (m: string) => {
    onChange(m)
    setOpen(false)
  }
  return (
    <div className="flex items-center justify-between">
      <button aria-label="Previous month" onClick={() => onChange(shiftMonth(month, -1))} className="rounded-full p-2 hover:bg-slate-200 dark:hover:bg-slate-800">
        <ChevronLeft size={20} />
      </button>
      <button
        aria-haspopup="dialog"
        onClick={() => {
          setYear(Number(month.slice(0, 4)))
          setOpen(true)
        }}
        className="flex items-center gap-1.5 rounded-full px-3 py-1 font-medium"
      >
        {monthLabel(month)}
        <ChevronDown size={16} className="text-slate-400" />
      </button>
      <button aria-label="Next month" onClick={() => onChange(shiftMonth(month, 1))} className="rounded-full p-2 hover:bg-slate-200 dark:hover:bg-slate-800">
        <ChevronRight size={20} />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Month">
        <div className="mb-3 flex items-center justify-between">
          <button aria-label="Earlier year" onClick={() => setYear(year - 1)} className="rounded-full p-2"><ChevronLeft size={20} /></button>
          <span className="font-medium tabular-nums">{year}</span>
          <button aria-label="Later year" onClick={() => setYear(year + 1)} className="rounded-full p-2"><ChevronRight size={20} /></button>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).map((m) => (
            <button
              key={m}
              aria-label={monthLabel(m)}
              aria-pressed={m === month}
              onClick={() => pick(m)}
              className={`h-12 rounded-xl font-medium transition active:scale-95 ${m === month ? 'bg-primary text-white' : 'glass-tile'} ${m === currentMonth() && m !== month ? 'ring-2 ring-accent' : ''}`}
            >
              {shortMonthLabel(m)}
            </button>
          ))}
        </div>
        {month !== currentMonth() && <button onClick={() => pick(currentMonth())} className={`${btnSecondary} mt-4 w-full`}>This month</button>}
      </Sheet>
    </div>
  )
}

export function ProgressBar({ value, max, onDark }: { value: number; max: number; onDark?: boolean }) {
  const pct = max > 0 ? value / max : 0
  const fill = onDark ? 'bg-white' : pct > 1 ? 'bg-rose-500' : pct >= 0.8 ? 'bg-amber-500' : 'bg-positive-bar'
  return (
    <div className={`h-2 overflow-hidden rounded-full ${onDark ? 'bg-white/25' : 'bg-slate-100 dark:bg-slate-800'}`}>
      <div className={`h-full rounded-full transition-[width] duration-500 ${fill}`} style={{ width: `${Math.min(pct, 1) * 100}%` }} />
    </div>
  )
}

/** A category, account or entry icon: just the emoji, in a fixed-size box so rows line up. */
export function CategoryIcon({ icon, size = 40 }: { icon: string; size?: number }) {
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center leading-none"
      style={{ width: size, height: size, fontSize: size * 0.68 }}
    >
      {icon}
    </span>
  )
}

/** The icon of a row in a list: beside the name, at the top. Always as wide, so icons and names line up down the list. */
export function RowIcon({ icon, small }: { icon: string; /** Beside a smaller name. */ small?: boolean }) {
  return (
    <span aria-hidden className={`grid w-7 shrink-0 place-items-center self-start leading-none ${small ? 'h-5 text-xl' : 'h-6 text-2xl'}`}>
      {icon}
    </span>
  )
}

/** What a row opens to, inside its own card: in line with the row, on a slightly darker background. */
export const openedCls = 'border-t border-slate-100 bg-slate-900/[0.03] dark:border-slate-800 dark:bg-black/20'

export function EmptyState({ icon, title, text, action }: { icon: string; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <div className="mb-3 text-4xl">{icon}</div>
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{text}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    // With one popup over another, Escape closes only the top one.
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && [...document.querySelectorAll('[role=dialog]')].at(-1) === box.current && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center" onClick={onClose}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="glass-sheet max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] shadow-xl ring-1 ring-white/60 dark:ring-white/10 sm:rounded-3xl"
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden" />
        <h2 className="mb-4 text-lg font-semibold">{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="glass grid grid-flow-col gap-1 rounded-xl p-1 ring-1 ring-white/60 dark:ring-white/10">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={`rounded-lg py-2 text-sm font-semibold transition ${value === o.value ? 'glass-tile-on shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Names on small tiles: at most 10 characters, then "…". */
export const tileName = (name: string) => ([...name].length > 10 ? `${[...name].slice(0, 10).join('').trimEnd()}…` : name)

/** A sideways-scrolling row of tiles, running edge to edge of the screen. */
export const tileRow =
  'relative -mx-4 grid snap-x auto-cols-[5.25rem] grid-flow-col gap-2.5 overflow-x-auto overscroll-x-contain px-4 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'

/** One tile (a category or an account on the Add screen). */
export const tileCls = (on: boolean) =>
  `relative flex h-[5.5rem] snap-start scroll-ml-4 flex-col items-center justify-center gap-1.5 overflow-hidden rounded-2xl px-2 text-center transition active:scale-95 ${
    on ? 'glass-tile-on shadow-md shadow-accent/20 ring-2 ring-accent' : 'glass-tile ring-1 ring-white/50 dark:ring-white/10'
  }`

export function TileFace({ icon, name, under }: { icon: string; name: string; under?: string }) {
  return (
    <>
      <span className="text-[1.65rem] leading-none">{icon}</span>
      <span className="w-full truncate text-[11px] font-medium leading-tight">{tileName(name)}</span>
      {under && <span className="-mt-1 w-full truncate text-[10px] leading-tight text-slate-500 dark:text-slate-400">{under}</span>}
    </>
  )
}

/** An on/off switch. */
export function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? 'bg-primary' : 'bg-slate-300 dark:bg-slate-700'}`}
    >
      <span className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-all ${on ? 'left-[1.375rem]' : 'left-0.5'}`} />
    </button>
  )
}

/** The highlight in a trip's lists: expenses not paid from its own account, and top-ups still to pay back. */
export const markedCls = 'font-semibold text-amber-600 dark:text-amber-400'

/** How many are highlighted, and `why` for screen readers. Nothing when none are. */
export const MarkedCount = ({ n, why }: { n: number; why: string }) => (n > 0 ? <span className="font-normal text-slate-500 dark:text-slate-400">· <span className={`tabular-nums ${markedCls}`}>{n}<span className="sr-only"> {why}</span></span></span> : null)

/** A section's title as a dropdown, with how many are in it. */
export function FoldTitle({ title, count, marked = 0, why = '', end, endClass = 'text-amber-600 dark:text-amber-400', open, onToggle }: { title: string; count: number; /** How many of them are highlighted, and why. */ marked?: number; why?: string; /** Shown at the end, e.g. a total. */ end?: string; endClass?: string; open: boolean; onToggle: () => void }) {
  return (
    <button onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left">
      <span className="min-w-0 flex-1 text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {title} <span className="font-normal">· {count}</span> <MarkedCount n={marked} why={why} />
      </span>
      {end && <span className={`shrink-0 text-sm font-semibold tabular-nums ${endClass}`}>{end}</span>}
      <ChevronDown size={18} className={`-mr-1 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
    </button>
  )
}
