import { presetRemembered, useRemembered } from '../lib/remember'
import { inPickingOrder, withFullNames, withSubs } from '../lib/categories'
import { useLiveQuery } from 'dexie-react-hooks'
import { Search, X } from 'lucide-react'
import { TransactionRow } from '../components/TransactionRow'
import { Card, EmptyState, Header, MonthPicker, btnPrimary } from '../components/ui'
import { db, type EntryType, type Transaction } from '../lib/db'
import { dayLabel } from '../lib/dates'
import { byId, sortTransactions, sumOf, useAccounts, useCategories, useMonthTransactions } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { navigate, switchTab } from '../lib/router'
import { useCurrency } from '../lib/settings'
import { grouped } from '../lib/funds'
import { guiltFreeExpenses } from '../lib/guiltFree'

interface Filters {
  query: string
  /** 'spent' and 'free' split the expenses the way Home's Spent and Guilt-free tabs do. */
  type: EntryType | 'all' | 'spent' | 'free'
  categoryId: number | 0
  accountId: number | 0
  allTime: boolean
}

const EMPTY: Filters = { query: '', type: 'all', categoryId: 0, accountId: 0, allTime: false }
const FILTERS_KEY = 'activity.filters'

/** Opens Activity on the chosen month with only what Home's Spent or Guilt-free tab counts. */
export function openActivity(type: 'spent' | 'free') {
  presetRemembered(FILTERS_KEY, { ...EMPTY, type } satisfies Filters)
  switchTab('/transactions')
}

const chip = (on: boolean) =>
  `shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${on ? 'bg-soft text-on-soft ring-accent' : 'glass-tile text-slate-700 ring-white/60 dark:text-slate-300 dark:ring-white/10'}`

/** All the filter pills share one width, whatever is picked; longer names end in "…". */
const pillWidth = 'pill-arrow w-[8.25rem] pr-7 overflow-hidden text-ellipsis whitespace-nowrap'

export default function Transactions({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const currency = useCurrency()
  const [f, setF] = useRemembered<Filters>(FILTERS_KEY, EMPTY)
  const set = (patch: Partial<Filters>) => setF((prev) => ({ ...prev, ...patch }))

  const monthTxs = useMonthTransactions(month)
  const allTxs = useLiveQuery(() => (f.allTime ? db.transactions.toArray() : []), [f.allTime])
  const categories = useCategories()
  const accounts = useAccounts()
  const source = f.allTime ? allTxs : monthTxs
  if (!source || !categories || !accounts) return <Header title="Activity" />

  const catMap = byId(withFullNames(categories))
  const catSet = f.categoryId ? withSubs(categories, f.categoryId) : null
  const accMap = byId(accounts)
  const bankOf = (t: Transaction) => accMap.get(accMap.get(t.accountId)?.parentId ?? 0)?.name
  /** Expenses show where they were paid from: "Maya · Grocery" for a fund, or just the account. */
  const paidFrom = (t: Transaction) => (t.type === 'expense' ? [bankOf(t), accMap.get(t.accountId)?.name].filter(Boolean).join(' · ') : undefined)
  const q = f.query.trim().toLowerCase()
  // Filtering by a bank includes its funds.
  const accSet = f.accountId ? new Set([f.accountId, ...accounts.filter((a) => a.parentId === f.accountId).map((a) => a.id)]) : undefined
  const split = f.type === 'spent' || f.type === 'free'
  const free = split ? guiltFreeExpenses(source, accounts) : null
  const kind = split ? 'expense' : f.type
  const filtered = source.filter((t) => {
    if (kind !== 'all' && t.type !== kind) return false
    if (free && free.has(t.id) !== (f.type === 'free')) return false
    if (catSet && !catSet.has(t.categoryId)) return false
    if (accSet && !accSet.has(t.accountId) && !(t.toAccountId !== undefined && accSet.has(t.toAccountId))) return false
    if (!q) return true
    const hay = [t.note, t.type === 'transfer' ? 'transfer' : catMap.get(t.categoryId)?.name, paidFrom(t) ?? accMap.get(t.accountId)?.name, t.toAccountId !== undefined ? accMap.get(t.toAccountId)?.name : '', (t.amount / 100).toFixed(2)].join(' ').toLowerCase()
    return hay.includes(q)
  })
  const active = f.query || f.type !== 'all' || f.categoryId || f.accountId
  const filterable = inPickingOrder(categories).filter((c) => (kind === 'all' || c.kind === kind) && (!c.archived || c.id === f.categoryId))

  const groups: { date: string; items: Transaction[] }[] = []
  for (const t of sortTransactions(filtered)) {
    const last = groups.at(-1)
    if (last?.date === t.date) last.items.push(t)
    else groups.push({ date: t.date, items: [t] })
  }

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
          <button className={`${chip(f.allTime)} w-[8.25rem]`} aria-pressed={f.allTime} onClick={() => set({ allTime: !f.allTime })}>All time</button>
          <select aria-label="Type" className={`${chip(f.type !== 'all')} ${pillWidth}`} value={f.type} onChange={(e) => set({ type: e.target.value as Filters['type'], categoryId: 0 })}>
            <option value="all">All types</option>
            <option value="expense">All expenses</option>
            <option value="spent">Spent</option>
            <option value="free">Guilt-free</option>
            <option value="income">Income</option>
            <option value="transfer">Transfers</option>
          </select>
          <select aria-label="Category" className={`${chip(!!f.categoryId)} ${pillWidth}`} value={f.categoryId} onChange={(e) => set({ categoryId: Number(e.target.value) })}>
            <option value={0}>All categories</option>
            {filterable.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
          </select>
          <select aria-label="Account" className={`${chip(!!f.accountId)} ${pillWidth}`} value={f.accountId} onChange={(e) => set({ accountId: Number(e.target.value) })}>
            <option value={0}>All accounts</option>
            {grouped(accounts).map(({ account: a, funds }) => [
              <option key={a.id} value={a.id}>{a.icon} {a.name}</option>,
              ...funds.map((x) => <option key={x.id} value={x.id}>{'\u00a0\u00a0\u00a0'}{x.icon} {x.name}</option>),
            ])}
          </select>
        </div>

        {!f.allTime && <MonthPicker month={month} onChange={setMonth} />}

        {(active || f.allTime) && filtered.length > 0 && (
          <div className="flex items-center justify-between gap-2 px-1 text-sm text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">
              {filtered.length} {filtered.length === 1 ? 'result' : 'results'}
              {sumOf(filtered, 'expense') > 0 && ` · spent ${formatMoney(sumOf(filtered, 'expense'), currency)}`}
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
              <EmptyState icon="📭" title="Nothing here yet" text="Transactions you add will show up here." action={<button className={btnPrimary} onClick={() => navigate('/add')}>Add transaction</button>} />
            )}
          </Card>
        ) : (
          groups.map(({ date, items }) => {
            // Transfers move money between your accounts, so they don't change the day's net.
            const net = items.reduce((s, t) => s + (t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : 0), 0)
            return (
              <div key={date}>
                <div className="flex justify-between px-1 pb-2 text-sm font-semibold text-slate-500 dark:text-slate-400">
                  <span>{dayLabel(date)}</span>
                  <span className="tabular-nums">{formatMoney(net, currency, 'exceptZero')}</span>
                </div>
                <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
                  {items.map((t) => (
                    <TransactionRow key={t.id} tx={t} category={catMap.get(t.categoryId)} account={accMap.get(t.accountId)} toAccount={t.toAccountId !== undefined ? accMap.get(t.toAccountId) : undefined} currency={currency} forAccount={accSet} detail={paidFrom(t)} />
                  ))}
                </Card>
              </div>
            )
          })
        )}
      </div>
    </>
  )
}
