import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { dayLabel, monthLabel } from '../lib/dates'
import { useRemembered } from '../lib/remember'
import { Card } from './ui'

/** What's open in a list that starts with today only: "Show more", and each date under it. Forgotten when you switch menus. */
export function useDays(name: string) {
  const [more, setMore] = useRemembered(`open.${name}`, false)
  const [dates, setDates] = useRemembered<string[]>(`open.${name}.dates`, [])
  /** Opens or closes a date ("2026-12-20") or a month ("2026-12"). */
  const toggle = (date: string) => setDates((prev) => (prev.includes(date) ? prev.filter((d) => d !== date) : [...prev, date]))
  return { more, setMore, isOpen: (date: string) => dates.includes(date), toggle, closeAll: () => setDates([]) }
}

/** One day's transactions with its total: always open (today, search results), or a dropdown when `onToggle` is given. */
export function DayGroup({ date, count, total, open = true, onToggle, children }: { date: string; count: number; total: string; open?: boolean; onToggle?: () => void; children: ReactNode }) {
  if (!onToggle)
    return (
      <div>
        <div className="flex justify-between px-1 pb-2 text-sm font-semibold text-slate-500 dark:text-slate-400">
          <span>{dayLabel(date)}</span>
          <span className="tabular-nums">{total}</span>
        </div>
        <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">{children}</Card>
      </div>
    )
  return (
    <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
      <button onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold">
        <span className="min-w-0 flex-1 truncate">
          {dayLabel(date)} <span className="font-normal text-slate-500 dark:text-slate-400">· {count}</span>
        </span>
        <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">{total}</span>
        <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && children}
    </Card>
  )
}

/** A month's dates, as a dropdown. */
export function MonthGroup({ month, count, total, open, onToggle, children }: { month: string; count: number; total: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div>
      <Card>
        <button onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3.5 text-left font-semibold">
          <span className="min-w-0 flex-1 truncate">
            {monthLabel(month)} <span className="font-normal text-slate-500 dark:text-slate-400">· {count}</span>
          </span>
          <span className="shrink-0 text-sm tabular-nums text-slate-500 dark:text-slate-400">{total}</span>
          <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </Card>
      {open && <div className="mt-2 space-y-2 pl-4">{children}</div>}
    </div>
  )
}

export const NothingToday = () => <Card className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">Nothing added today.</Card>
