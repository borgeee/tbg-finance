import { presetRemembered, useRemembered } from '../lib/remember'
import { withFullNames, withSubs } from '../lib/categories'
import { useLiveQuery } from 'dexie-react-hooks'
import { Search, X } from 'lucide-react'
import { Picker, accountGroups, categoryGroups } from '../components/Picker'
import { DayGroup, MonthGroup, NothingToday, useDays } from '../components/DayGroup'
import { TransactionRow } from '../components/TransactionRow'
import { Card, EmptyState, Header, MonthPicker, btnPrimary, btnSecondary } from '../components/ui'
import { db, type EntryType, type Transaction } from '../lib/db'
import { today } from '../lib/dates'
import { accountDelta, byId, sortTransactions, sumOf, useAccounts, useCategories, useMonthTransactions } from '../lib/hooks'
import { allOwed, coveredByOthers, useLoans } from '../lib/payBack'
import { formatMoney } from '../lib/money'
import { chooseType } from '../lib/addType'
import { switchTab } from '../lib/router'
import { useCurrency } from '../lib/settings'
import { paidFrom } from '../lib/funds'
import { guiltFreeAccounts, guiltFreeExpenses } from '../lib/guiltFree'

interface Filters {
  query: string
  /** 'spent' and 'free' split the expenses the way Home's Spent and Guilt-free tabs do. 'payback' is what another fund should pay back, and the transfers that did. */
  type: EntryType | 'all' | 'spent' | 'free' | 'payback'
  categoryId: number | 0
  accountId: number | 0
  allTime: boolean
}

const EMPTY: Filters = { query: '', type: 'all', categoryId: 0, accountId: 0, allTime: false }
const FILTERS_KEY = 'activity.filters'

/**
 * Opens Activity on All types, or, from View all on Home's Spent or Guilt-free tab, with only
 * what that tab counts, or, from Home's To pay back, with every payback. Other filters are cleared for those.
 * `open` are months and dates to start with open.
 */
/** How many earlier dates show under today before Show more. */
const RECENT_DAYS = 3

export function openActivity(type: 'all' | 'spent' | 'free' | 'payback' = 'all', open?: string[]) {
  presetRemembered<Filters>(FILTERS_KEY, EMPTY, (prev) => ({ ...(type === 'all' && prev.type !== 'payback' ? prev : EMPTY), type, ...(type === 'payback' ? { allTime: true } : {}) }))
  if (open) presetRemembered<string[]>('open.activity.dates', [], () => [...new Set(open)])
  switchTab('/transactions')
}

const chip = (on: boolean) =>
  `shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${on ? 'bg-soft text-on-soft ring-accent' : 'glass-tile text-slate-700 ring-white/60 dark:text-slate-300 dark:ring-white/10'}`

/** All the filter pills share one width, whatever is picked; longer names end in "…". */
const pillWidth = 'flex w-[8.75rem] items-center gap-1 text-left'

const TYPES = [
  { value: 'all', label: 'All types' },
  { value: 'expense', label: 'All expenses' },
  { value: 'spent', label: 'Spent' },
  { value: 'free', label: 'Guilt-free' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfers' },
  { value: 'payback', label: 'Paybacks' },
]

export default function Transactions({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const currency = useCurrency()
  const [f, setF] = useRemembered<Filters>(FILTERS_KEY, EMPTY)
  const days = useDays('activity')
  const set = (patch: Partial<Filters>) => {
    // A new filter starts with its months and dates closed.
    if (!('query' in patch)) days.closeAll()
    setF((prev) => ({ ...prev, ...patch }))
  }

  const monthTxs = useMonthTransactions(month)
  const allTxs = useLiveQuery(() => (f.allTime ? db.transactions.toArray() : []), [f.allTime])
  const categories = useCategories()
  const accounts = useAccounts()
  const loans = useLoans()
  const source = f.allTime ? allTxs : monthTxs
  if (!source || !categories || !accounts || !loans) return <Header title="Activity" />

  const catMap = byId(withFullNames(categories))
  const catSet = f.categoryId ? withSubs(categories, f.categoryId) : null
  const accMap = byId(accounts)
  const q = f.query.trim().toLowerCase()
  // Filtering by a bank includes its funds.
  const accSet = f.accountId ? new Set([f.accountId, ...accounts.filter((a) => a.parentId === f.accountId).map((a) => a.id)]) : undefined
  const split = f.type === 'spent' || f.type === 'free'
  const free = split ? guiltFreeExpenses(source, accounts, coveredByOthers(loans, guiltFreeAccounts(accounts))) : null
  const kind = split ? 'expense' : f.type === 'payback' ? 'all' : f.type
  const paybacks = f.type === 'payback'
  const filtered = source.filter((t) => {
    if (kind !== 'all' && t.type !== kind) return false
    if (paybacks && t.owedBy === undefined && !t.payback) return false
    if (free && free.has(t.id) !== (f.type === 'free')) return false
    if (catSet && !catSet.has(t.categoryId)) return false
    if (accSet && !accSet.has(t.accountId) && ![t.toAccountId, t.asideFrom, t.asideTo].some((id) => id !== undefined && accSet.has(id))) return false
    if (!q) return true
    const hay = [t.note, t.description, t.type === 'transfer' ? 'transfer' : catMap.get(t.categoryId)?.name, paidFrom(t, accMap) ?? accMap.get(t.accountId)?.name, t.toAccountId !== undefined ? accMap.get(t.toAccountId)?.name : '', (t.amount / 100).toFixed(2)].join(' ').toLowerCase()
    return hay.includes(q)
  })
  const active = !!f.query || f.type !== 'all' || !!f.categoryId || !!f.accountId
  const filterable = categories.filter((c) => (kind === 'all' || c.kind === kind) && (!c.archived || c.id === f.categoryId))

  const groups: { date: string; items: Transaction[] }[] = []
  for (const t of sortTransactions(filtered)) {
    const last = groups.at(-1)
    if (last?.date === t.date) last.items.push(t)
    else groups.push({ date: t.date, items: [t] })
  }
  const now = today()
  const todayFirst = !active && (f.allTime || month === now.slice(0, 7))
  // Without a filter, the last few days before today show too, so it never opens on an empty page.
  const recent = f.allTime ? [] : groups.filter((g) => g.date < now).slice(0, RECENT_DAYS)
  /** The dates below today: every one that matches a filter, the last few, or the rest once Show more is on. */
  const listed = !todayFirst ? groups : days.more ? groups.filter((g) => g.date !== now) : recent
  // All time groups the dates by month.
  const months: { month: string; days: typeof groups; items: Transaction[] }[] = []
  for (const g of listed) {
    const m = g.date.slice(0, 7)
    if (months.at(-1)?.month !== m) months.push({ month: m, days: [], items: [] })
    months.at(-1)!.days.push(g)
    months.at(-1)!.items.push(...g.items)
  }
  // Transfers move money between your accounts, so they don't change the net. On their own, it's how much was moved.
  // With an account picked, it's what went in or out of that account.
  const totalOf = (items: Transaction[]) =>
    accSet
      ? formatMoney(items.reduce((s, t) => s + accountDelta(t, accSet), 0), currency, 'exceptZero')
      : paybacks
      ? // What was owed, less what was paid back.
        formatMoney(items.reduce((s, t) => s + (t.owedBy !== undefined ? -t.amount : (t.payback ?? 0)), 0), currency, 'exceptZero')
      : f.type === 'transfer'
      ? formatMoney(items.reduce((s, t) => s + t.amount, 0), currency)
      : formatMoney(items.reduce((s, t) => s + (t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : 0), 0), currency, 'exceptZero')
  /** A date's transactions: a dropdown, or always open for today and for search results, so nothing you typed for is hidden. */
  const day = ({ date, items }: (typeof groups)[number], always = false) => (
    <DayGroup key={date} date={date} count={items.length} total={totalOf(items)} open={always || days.isOpen(date)} onToggle={always ? undefined : () => days.toggle(date)}>
      {items.map((t) => (
        <TransactionRow key={t.id} tx={t} category={catMap.get(t.categoryId)} account={accMap.get(t.accountId)} toAccount={t.toAccountId !== undefined ? accMap.get(t.toAccountId) : undefined} currency={currency} forAccount={accSet} detail={paybacks && t.type === 'expense' ? [t.note && categories.find((c) => c.id === t.categoryId)?.name, accMap.get(t.accountId)?.name].filter(Boolean).join(' · ') : paidFrom(t, accMap)} />
      ))}
    </DayGroup>
  )

  return (
    <>
      <Header title="Activity" />
      <div className="space-y-4 px-4">
        <div className="relative">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={f.query}
            onChange={(e) => set({ query: e.target.value })}
            placeholder="Search notes, categories, amounts"
            aria-label="Search transactions"
            className="glass w-full rounded-xl py-2.5 pl-10 pr-10 text-base outline-none ring-1 ring-white/60 placeholder:text-slate-400 focus:ring-2 focus:ring-accent dark:ring-white/10 [&::-webkit-search-cancel-button]:hidden"
          />
          {f.query && (
            <button aria-label="Clear search" onClick={() => set({ query: '' })} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
              <X size={16} />
            </button>
          )}
        </div>

        <div className="-mx-4 -mt-1 flex gap-2 overflow-x-auto px-4 pt-1 pb-2 [scrollbar-width:none]">
          <button className={`${chip(f.allTime)} w-[8.75rem]`} aria-pressed={f.allTime} onClick={() => set({ allTime: !f.allTime })}>All time</button>
          <Picker
            title="Type"
            className={`${chip(f.type !== 'all')} ${pillWidth}`}
            value={f.type}
            onChange={(v) => set({ type: v as Filters['type'], categoryId: 0 })}
            groups={[{ options: TYPES }]}
          />
          <Picker
            title="Category"
            className={`${chip(!!f.categoryId)} ${pillWidth}`}
            value={String(f.categoryId)}
            onChange={(v) => set({ categoryId: Number(v) })}
            groups={[{ options: [{ value: '0', label: 'All categories' }] }, ...categoryGroups(filterable, { all: true })]}
          />
          <Picker
            title="Account"
            className={`${chip(!!f.accountId)} ${pillWidth}`}
            value={String(f.accountId)}
            onChange={(v) => set({ accountId: Number(v) })}
            groups={[{ options: [{ value: '0', label: 'All accounts' }] }, ...accountGroups(accounts, { all: true })]}
          />
        </div>

        {!f.allTime && <MonthPicker month={month} onChange={setMonth} />}

        {(active || f.allTime) && filtered.length > 0 && (
          <div className="flex items-center justify-between gap-2 px-1 text-sm text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">
              {filtered.length} {filtered.length === 1 ? 'result' : 'results'}
              {paybacks && ` · ${formatMoney(allOwed(loans, accounts).reduce((s, o) => s + o.amount, 0), currency)} still to pay back`}
              {!paybacks && sumOf(filtered, 'expense') > 0 && ` · spent ${formatMoney(sumOf(filtered, 'expense'), currency)}`}
              {sumOf(filtered, 'income') > 0 && ` · income ${formatMoney(sumOf(filtered, 'income'), currency)}`}
            </span>
            {active && <button onClick={() => setF({ ...EMPTY, allTime: f.allTime })} className="shrink-0 font-medium text-accent">Clear</button>}
          </div>
        )}

        {groups.length === 0 ? (
          <Card>
            {active ? (
              <EmptyState icon="🔍" title="No matches" text={f.allTime ? 'Nothing matches these filters.' : 'Nothing matches in this month. Try “All time”.'} action={<button className={btnPrimary} onClick={() => setF({ ...EMPTY, allTime: f.allTime })}>Clear filters</button>} />
            ) : (
              <EmptyState icon="📭" title="Nothing here yet" text="Transactions you add will show up here." action={<button className={btnPrimary} onClick={chooseType}>Add transaction</button>} />
            )}
          </Card>
        ) : (
          <>
            {/* Without a filter, it starts with today and the last few days; Show more adds the other dates. */}
            {todayFirst && (groups.some((g) => g.date === now) ? groups.filter((g) => g.date === now).map((g) => day(g, true)) : recent.length === 0 && <NothingToday />)}
            {f.allTime && !q
              ? months.map((m) => (
                  <MonthGroup key={m.month} month={m.month} count={m.items.length} total={totalOf(m.items)} open={days.isOpen(m.month)} onToggle={() => days.toggle(m.month)}>
                    {m.days.map((g) => day(g))}
                  </MonthGroup>
                ))
              : listed.map((g) => day(g, !!q || (todayFirst && !days.more)))}
            {todayFirst && (days.more || groups.filter((g) => g.date !== now).length > recent.length) && (
              <button onClick={() => days.setMore(!days.more)} className={`${btnSecondary} w-full`}>{days.more ? 'Show less' : 'Show more'}</button>
            )}
          </>
        )}
      </div>
    </>
  )
}
