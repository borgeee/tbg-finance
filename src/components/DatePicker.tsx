import { useState } from 'react'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { addDays, dayLabel, monthLabel, parseISODate, shiftMonth, today } from '../lib/dates'
import { dueDateIn, ordinal } from '../lib/due'
import { monthName, monthsLabel } from '../lib/categories'
import { Sheet, btnPrimary, btnSecondary, inputCls } from './ui'

const cell = (on: boolean) => `h-11 rounded-xl font-medium tabular-nums transition active:scale-95 ${on ? 'bg-primary text-white' : 'glass-tile'}`

/** A date field: shows "Today" or "Fri, Dec 18", and opens a small calendar. One tap picks the day. */
export function DatePicker({ title = 'Date', value, onChange }: { title?: string; value: string; onChange: (iso: string) => void }) {
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(value.slice(0, 7))
  const now = today()
  const pick = (iso: string) => {
    onChange(iso)
    setOpen(false)
  }
  const blanks = parseISODate(`${month}-01`).getDay()
  const days = Number(dueDateIn(month, 31).slice(8))
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${title}: ${dayLabel(value)}`}
        onClick={() => {
          setMonth(value.slice(0, 7))
          setOpen(true)
        }}
        className={`${inputCls} flex items-center gap-2 text-left`}
      >
        <span className="min-w-0 flex-1 truncate">{dayLabel(value)}</span>
        <CalendarDays size={18} className="shrink-0 text-slate-400" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <div className="mb-4 grid grid-cols-2 gap-2">
          {[addDays(now, -1), now].map((iso) => (
            <button type="button" key={iso} aria-pressed={iso === value} onClick={() => pick(iso)} className={cell(iso === value)}>{dayLabel(iso)}</button>
          ))}
        </div>
        <div className="mb-2 flex items-center justify-between">
          <button type="button" aria-label="Earlier month" onClick={() => setMonth(shiftMonth(month, -1))} className="rounded-full p-2"><ChevronLeft size={20} /></button>
          <span className="font-medium">{monthLabel(month)}</span>
          <button type="button" aria-label="Later month" onClick={() => setMonth(shiftMonth(month, 1))} className="rounded-full p-2"><ChevronRight size={20} /></button>
        </div>
        {/* Always six weeks tall, so the arrows stay put from month to month. */}
        <div className="grid min-h-[20.5rem] grid-cols-7 content-start gap-1.5 text-center">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i} aria-hidden className="pb-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">{d}</span>)}
          {Array.from({ length: days }, (_, i) => {
            const iso = `${month}-${String(i + 1).padStart(2, '0')}`
            return (
              <button
                type="button"
                key={iso}
                aria-label={dayLabel(iso)}
                aria-pressed={iso === value}
                onClick={() => pick(iso)}
                style={i === 0 ? { gridColumnStart: blanks + 1 } : undefined}
                className={`${cell(iso === value)} ${iso === now && iso !== value ? 'ring-2 ring-accent' : ''}`}
              >
                {i + 1}
              </button>
            )
          })}
        </div>
      </Sheet>
    </>
  )
}

/** A day of the month (a due day, a card's cut-off): tap a number. */
export function DayPicker({ title, value, onChange, none = 'Not set' }: { title: string; value?: number; onChange: (day?: number) => void; none?: string }) {
  const [open, setOpen] = useState(false)
  const pick = (day?: number) => {
    onChange(day)
    setOpen(false)
  }
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={`${title}: ${value ? ordinal(value) : 'Not set'}`} onClick={() => setOpen(true)} className={`${inputCls} flex items-center gap-2 text-left`}>
        <span className={`min-w-0 flex-1 truncate ${value ? '' : 'text-slate-500 dark:text-slate-400'}`}>{value ? ordinal(value) : 'Not set'}</span>
        <ChevronDown size={18} className="shrink-0 text-slate-400" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <div className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
            <button type="button" key={d} aria-label={ordinal(d)} aria-pressed={d === value} onClick={() => pick(d)} className={cell(d === value)}>{d}</button>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Shorter months use their last day.</p>
        {value && <button type="button" onClick={() => pick(undefined)} className={`${btnSecondary} mt-3 w-full`}>{none}</button>}
      </Sheet>
    </>
  )
}

/** Which months something applies in: shows "Every month" or "Oct – Dec", and opens the twelve months to tap on or off. */
export function MonthsPicker({ title, value, onChange }: { title: string; value?: number[]; onChange: (months?: number[]) => void }) {
  const [open, setOpen] = useState(false)
  const all = !value?.length || value.length === 12
  const on = (m: number) => all || value!.includes(m)
  const toggle = (m: number) => {
    const next = all ? [m] : on(m) ? value!.filter((x) => x !== m) : [...value!, m].sort((a, b) => a - b)
    // At least one month; picking all twelve is the same as every month.
    if (next.length > 0) onChange(next.length === 12 ? undefined : next)
  }
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={`${title}: ${monthsLabel(value)}`} onClick={() => setOpen(true)} className={`${inputCls} flex items-center gap-2 text-left`}>
        <span className="min-w-0 flex-1 truncate">{monthsLabel(value)}</span>
        <ChevronDown size={18} className="shrink-0 text-slate-400" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">{all ? 'Every month. Tap a month to pick only that one, then add others.' : `${monthsLabel(value)}. Tap to add or take away a month.`}</p>
        <div className="grid grid-cols-4 gap-1.5">
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
            <button type="button" key={m} aria-pressed={!all && on(m)} onClick={() => toggle(m)} className={cell(!all && on(m))}>{monthName(m)}</button>
          ))}
        </div>
        <div className="mt-4 flex gap-2">
          {!all && <button type="button" onClick={() => onChange(undefined)} className={`${btnSecondary} flex-1`}>Every month</button>}
          <button type="button" onClick={() => setOpen(false)} className={`${btnPrimary} flex-1`}>Done</button>
        </div>
      </Sheet>
    </>
  )
}
