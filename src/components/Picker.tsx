import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import type { Account, Category } from '../lib/db'
import { groupCategories } from '../lib/categories'
import { grouped } from '../lib/funds'
import { useKeyboardHeight } from '../lib/keyboard'
import { CategoryIcon, Sheet, inputCls } from './ui'

export interface PickOption {
  value: string
  label: string
  icon?: string
  /** Shown small under the name, e.g. what pays for it now. */
  note?: string
  /** Shown at the end of the row, e.g. a balance. */
  end?: string
  /** Shown on the closed field instead of the label. */
  short?: string
}
export interface PickGroup {
  title?: string
  options: PickOption[]
}

/** A field that opens a popup list to choose from. Every dropdown in the app uses it, so they all look and work the same. */
export function Picker({ title, value, groups, onChange, placeholder = 'Choose one', className, valueClassName = '' }: {
  title: string
  value: string
  groups: PickGroup[]
  onChange: (value: string) => void
  placeholder?: string
  /** Replaces the look of the closed field (e.g. a filter pill). */
  className?: string
  valueClassName?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const keyboard = useKeyboardHeight()
  useEffect(() => {
    if (open) list.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [open])
  const close = () => {
    setOpen(false)
    setQuery('')
  }
  const picked = groups.flatMap((g) => g.options).find((o) => o.value === value)
  const text = picked ? (picked.short ?? picked.label) : placeholder
  const long = open && groups.reduce((n, g) => n + g.options.length, 0) > 8
  const q = query.trim().toLowerCase()
  const shown = open ? groups.map((g) => ({ ...g, options: q ? g.title?.toLowerCase().includes(q) ? g.options : g.options.filter((o) => `${o.label} ${o.note ?? ''}`.toLowerCase().includes(q)) : g.options })).filter((g) => g.options.length > 0) : []
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={`${title}: ${text}`} onClick={() => setOpen(true)} className={className ?? `${inputCls} flex items-center gap-2 text-left`}>
        <span className={`min-w-0 flex-1 truncate ${picked ? valueClassName : 'text-slate-500 dark:text-slate-400'}`}>
          {picked?.icon ? `${picked.icon} ` : ''}
          {text}
        </span>
        <ChevronDown size={className ? 14 : 18} className="shrink-0 text-slate-400" />
      </button>
      <Sheet open={open} onClose={close} title={title}>
        {long && <input value={query} onChange={(e) => setQuery(e.target.value)} type="search" enterKeyHint="search" placeholder="Search" aria-label={`Search ${title}`} className={`${inputCls} mb-3`} />}
        {/* A long list scrolls by itself, so the search box stays in view and the popup keeps its size as you type. */}
        <div ref={list} className={`-mx-2 ${long ? 'overflow-y-auto overscroll-contain' : ''}`} style={long ? { height: `min(55dvh, calc(90dvh - ${keyboard}px - 10.5rem))` } : undefined}>
          {shown.map((g, i) => (
            <div key={g.title ?? `group-${i}`} className={g.title ? 'mt-3 first:mt-0' : ''}>
              {g.title && <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{g.title}</p>}
              {g.options.map((o) => (
                <button
                  type="button"
                  key={o.value}
                  aria-pressed={o.value === value}
                  onClick={() => {
                    onChange(o.value)
                    close()
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left ${o.value === value ? 'bg-soft text-on-soft' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'}`}
                >
                  {o.icon && <CategoryIcon icon={o.icon} size={30} />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{o.label}</span>
                    {o.note && <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{o.note}</span>}
                  </span>
                  {o.end && <span className="shrink-0 text-sm tabular-nums text-slate-500 dark:text-slate-400">{o.end}</span>}
                  <Check size={18} className={`shrink-0 text-accent ${o.value === value ? '' : 'invisible'}`} />
                </button>
              ))}
            </div>
          ))}
          {shown.length === 0 && open && <p className="px-2 py-3 text-sm text-slate-500 dark:text-slate-400">Nothing found.</p>}
        </div>
        {long && <div style={{ height: keyboard }} />}
      </Sheet>
    </>
  )
}

/** A label with its field beside it. */
export function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="shrink-0 text-sm font-medium">{label}</span>
      <div className="w-[58%] min-w-0">{children}</div>
    </div>
  )
}

/** Categories by main category. `all` also lets you pick a main category (every one, or only some) with everything in it. */
export function categoryGroups(categories: Category[], { all = false, prefix = '', extra }: { all?: boolean | ((c: Category) => boolean); prefix?: string; extra?: (c: Category) => Partial<PickOption> } = {}): PickGroup[] {
  const option = (c: Category): PickOption => ({ value: `${prefix}${c.id}`, label: c.name, icon: c.icon, ...extra?.(c) })
  const groups = groupCategories(categories)
  const single = groups.filter((g) => g.subs.length === 0).map((g) => option(g.category))
  return [
    ...groups
      .filter((g) => g.subs.length > 0)
      .map((g) => ({ title: g.category.name, options: [...((typeof all === 'function' ? all(g.category) : all) ? [{ ...option(g.category), label: `All ${g.category.name}`, short: g.category.name }] : []), ...g.subs.map(option)] })),
    ...(single.length ? [{ title: groups.length > single.length ? 'Other' : undefined, options: single }] : []),
  ]
}

/** Accounts by bank. Only those in `allowed` can be picked; `all` also lets you pick a bank with all its funds. */
export function accountGroups(accounts: Account[], { allowed, all = false, prefix = '', extra }: { allowed?: Set<number>; all?: boolean; prefix?: string; extra?: (a: Account) => Partial<PickOption> } = {}): PickGroup[] {
  const option = (a: Account): PickOption => ({ value: `${prefix}${a.id}`, label: a.name, icon: a.icon, ...extra?.(a) })
  const ok = (a: Account) => !allowed || allowed.has(a.id)
  const banks = grouped(accounts).map((g) => ({ bank: g.account, hasFunds: g.funds.length > 0, funds: g.funds.filter(ok) }))
  const single = banks.filter((b) => !b.hasFunds && ok(b.bank)).map((b) => option(b.bank))
  const withFunds = banks.filter((b) => b.funds.length > 0)
  return [
    ...withFunds.map((b) => ({ title: b.bank.name, options: [...(all ? [{ ...option(b.bank), label: `All ${b.bank.name}`, short: b.bank.name }] : []), ...b.funds.map(option)] })),
    ...(single.length ? [{ title: withFunds.length ? 'Other accounts' : undefined, options: single }] : []),
  ]
}
