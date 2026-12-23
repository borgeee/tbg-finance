import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronDown } from 'lucide-react'
import { MonthlyChart } from '../components/MonthlyChart'
import { Card, CategoryIcon, EmptyState, Header, MonthPicker, SectionTitle } from '../components/ui'
import { db } from '../lib/db'
import { shiftMonth } from '../lib/dates'
import { byId, sortTransactions, spendByCategory, sumOf, useAccounts, useCategories } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { useCurrency } from '../lib/settings'
import { CardsCard } from '../components/CardsCard'
import { useRemembered, useRememberedSet } from '../lib/remember'
import { AccountsCard } from '../components/AccountsCard'
import { IncomeFlowCard } from '../components/IncomeFlowCard'
import { topLevel } from '../lib/categories'
import { guiltFreeAccounts, guiltFreeExpenses, guiltFreeByAccount } from '../lib/guiltFree'
import { coveredByOthers, useLoans } from '../lib/payBack'
import { TransactionRow } from '../components/TransactionRow'

const MONTHS = 6

export default function Insights({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const currency = useCurrency()
  const categories = useCategories()
  const accounts = useAccounts()
  /** Where it went: closed shows the total, open lists every category. */
  const [open, setOpen] = useRemembered('open.spending', false)
  /** Accounts whose guilt-free spending is showing. */
  const [openFree, setOpenFree] = useRememberedSet('open.spending.free')
  const loans = useLoans()
  const first = shiftMonth(month, -(MONTHS - 1))
  const range = useLiveQuery(() => db.transactions.where('date').between(`${first}-01`, `${month}-31`, true, true).toArray(), [first, month])
  if (!range || !categories || !accounts || !loans) return <Header title="Insights" />

  const catMap = byId(categories)
  const accMap = byId(accounts)
  const months = Array.from({ length: MONTHS }, (_, i) => shiftMonth(first, i))
  const totals = months.map((m) => {
    const t = range.filter((x) => x.date.startsWith(m))
    return { month: m, income: sumOf(t, 'income'), spent: sumOf(t, 'expense') }
  })
  const txs = range.filter((x) => x.date.startsWith(month))
  // Spent leaves out guilt-free money, the same as on Home; what another account paid back for it counts as spent.
  const covered = coveredByOthers(loans, guiltFreeAccounts(accounts))
  const free = guiltFreeExpenses(txs, accounts, covered)
  const spentTxs = txs.flatMap((t) => (!free.has(t.id) ? [t] : covered.has(t.id) ? [{ ...t, amount: covered.get(t.id)! }] : []))
  const spent = sumOf(spentTxs, 'expense')
  const freeRows = guiltFreeByAccount(txs, accounts, categories, free).map((r) => {
    const inSpent = r.list.reduce((s, t) => s + (free.has(t.id) ? (covered.get(t.id) ?? 0) : t.amount), 0)
    return { ...r, a: accMap.get(r.id), inSpent }
  })
  // Spending per main category, with its subcategories (and anything put on the main category itself) beneath.
  const mainOf = topLevel(categories)
  const grouped = new Map<number, { amount: number; parts: Map<number, number> }>()
  for (const [id, amount] of spendByCategory(spentTxs)) {
    const g = grouped.get(mainOf(id)) ?? { amount: 0, parts: new Map<number, number>() }
    g.amount += amount
    g.parts.set(id, (g.parts.get(id) ?? 0) + amount)
    grouped.set(mainOf(id), g)
  }
  const rows = [...grouped]
    .map(([id, g]) => ({
      c: catMap.get(id),
      amount: g.amount,
      // Only list the breakdown when some of it went to a subcategory.
      parts: [...g.parts].some(([pid]) => pid !== id)
        ? [...g.parts].map(([pid, amount]) => ({ c: catMap.get(pid), general: pid === id, amount })).sort((a, b) => b.amount - a.amount)
        : [],
    }))
    .sort((a, b) => b.amount - a.amount)
  const maxRow = rows[0]?.amount ?? 0

  const fmt = (c: number) => formatMoney(c, currency)
  const hasHistory = totals.some((t) => t.income || t.spent)

  return (
    <>
      <Header title="Insights" />
      <div className="space-y-5 px-4">
        <MonthPicker month={month} onChange={setMonth} />

        <IncomeFlowCard txs={txs} categories={categories} accounts={accounts} fmt={fmt} />

        <div>
          <SectionTitle>Where it went</SectionTitle>
          <Card className="overflow-hidden">
            {rows.length + freeRows.length === 0 ? (
              <EmptyState icon="🧭" title="No spending this month" text="Add expenses to see where your money goes." />
            ) : (
              <>
              <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">Spent</span>
                  <span className="block text-sm text-slate-500 dark:text-slate-400">{rows.length} {rows.length === 1 ? 'category' : 'categories'}</span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{fmt(spent)}</span>
                <ChevronDown size={18} className={`-mr-1 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
              </button>
              {open && <ul className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                {rows.map(({ c, amount, parts }, i) => (
                  <li key={c?.id ?? i} className="px-4 py-3">
                    <div className="flex items-center gap-3">
                    <CategoryIcon icon={c?.icon ?? '❔'} size={32} />
                    <div className="min-w-0 flex-1">
                      <div className="mb-1.5 flex justify-between gap-2 text-sm">
                        <span className="truncate font-medium">{c?.name ?? 'Uncategorised'}</span>
                        <span className="shrink-0 tabular-nums">
                          <span className="font-semibold">{fmt(amount)}</span>
                          <span className="ml-1.5 text-slate-500 dark:text-slate-400">{Math.round((amount / spent) * 100)}%</span>
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800">
                        <div className="h-full rounded-[4px] bg-accent" style={{ width: `${(amount / maxRow) * 100}%` }} />
                      </div>
                    </div>
                    </div>
                    {parts.length > 0 && (
                      <ul className="mt-2 space-y-1 pl-11 text-sm text-slate-600 dark:text-slate-300">
                        {parts.map((p, j) => (
                          <li key={p.c?.id ?? j} className="flex justify-between gap-2">
                            <span className="truncate">{p.general ? `${p.c?.name ?? ''} (general)` : `${p.c?.icon ?? ''} ${p.c?.name ?? 'Uncategorised'}`}</span>
                            <span className="shrink-0 tabular-nums">{fmt(p.amount)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>}
              {freeRows.length > 0 && (
                <p className="border-y border-slate-200 bg-slate-100 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">Guilt-free, by account used</p>
              )}
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {freeRows.map((r) => {
                  const isOpen = openFree.has(r.id)
                  return (
                    <div key={r.id}>
                      <button onClick={() => setOpenFree((prev) => new Set(isOpen ? [...prev].filter((x) => x !== r.id) : [...prev, r.id]))} aria-expanded={isOpen} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <CategoryIcon icon={r.a?.icon ?? '❔'} size={32} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{r.a?.name ?? 'Deleted account'}</span>
                          <span className="block text-sm text-slate-500 dark:text-slate-400">
                            {r.inSpent === 0 ? 'Not in Spent' : r.inSpent === r.amount ? 'In Spent' : `${fmt(r.inSpent)} in Spent`}
                          </span>
                        </span>
                        <span className="shrink-0 font-semibold tabular-nums">{fmt(r.amount)}</span>
                        <ChevronDown size={18} className={`-mr-1 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                      </button>
                      {isOpen && (
                        <div className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                          {sortTransactions(r.list).map((t) => (
                            <TransactionRow key={t.id} tx={t} category={catMap.get(t.categoryId)} account={r.a} currency={currency} showDate detail={t.note ? (catMap.get(t.categoryId)?.name ?? '') : ''} />
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
              </>
            )}
          </Card>
        </div>

        <CardsCard currency={currency} />

        <div>
          <SectionTitle>Last {MONTHS} months</SectionTitle>
          <Card className="p-4">
            {hasHistory ? (
              <MonthlyChart key={month} data={totals} currency={currency} />
            ) : (
              <EmptyState icon="📊" title="Not enough history yet" text="Your monthly income and spending will appear here." />
            )}
          </Card>
        </div>

        <AccountsCard currency={currency} />
      </div>
    </>
  )
}
