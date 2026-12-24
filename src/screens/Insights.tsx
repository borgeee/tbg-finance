import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronDown } from 'lucide-react'
import { MonthlyChart } from '../components/MonthlyChart'
import { Card, EmptyState, Header, MonthPicker, RowIcon, SectionTitle } from '../components/ui'
import { db } from '../lib/db'
import { shiftMonth } from '../lib/dates'
import { byId, spendByCategory, sumOf, useAccounts, useCategories } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { useCurrency } from '../lib/settings'
import { CardsCard } from '../components/CardsCard'
import { useRemembered } from '../lib/remember'
import { AccountsCard } from '../components/AccountsCard'
import { IncomeFlowCard } from '../components/IncomeFlowCard'
import { topLevel } from '../lib/categories'

const MONTHS = 6

export default function Insights({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const currency = useCurrency()
  const categories = useCategories()
  const accounts = useAccounts()
  /** Where it went: closed shows the total, open lists every category. */
  const [open, setOpen] = useRemembered('open.spending', false)
  const first = shiftMonth(month, -(MONTHS - 1))
  const range = useLiveQuery(() => db.transactions.where('date').between(`${first}-01`, `${month}-31`, true, true).toArray(), [first, month])
  if (!range || !categories || !accounts) return <Header title="Insights" />

  const catMap = byId(categories)
  const months = Array.from({ length: MONTHS }, (_, i) => shiftMonth(first, i))
  const totals = months.map((m) => {
    const t = range.filter((x) => x.date.startsWith(m))
    return { month: m, income: sumOf(t, 'income'), spent: sumOf(t, 'expense') }
  })
  const txs = range.filter((x) => x.date.startsWith(month))
  const spent = sumOf(txs, 'expense')
  // Spending per main category, with its subcategories (and anything put on the main category itself) beneath.
  // What was bought on a credit card is listed under the card instead.
  const cards = accounts.filter((a) => a.card)
  const onCard = (t: { accountId: number }) => cards.some((a) => a.id === t.accountId)
  const mainOf = topLevel(categories)
  const grouped = new Map<number, { amount: number; parts: Map<number, number> }>()
  for (const [id, amount] of spendByCategory(txs.filter((t) => !onCard(t)))) {
    const g = grouped.get(mainOf(id)) ?? { amount: 0, parts: new Map<number, number>() }
    g.amount += amount
    g.parts.set(id, (g.parts.get(id) ?? 0) + amount)
    grouped.set(mainOf(id), g)
  }
  const categoryRows = [...grouped]
    .map(([id, g]) => ({
      key: `c${id}`,
      c: catMap.get(id) as { name: string; icon: string } | undefined,
      amount: g.amount,
      // Only list the breakdown when some of it went to a subcategory.
      parts: [...g.parts].some(([pid]) => pid !== id)
        ? [...g.parts].map(([pid, amount]) => ({ c: catMap.get(pid), general: pid === id, amount })).sort((a, b) => b.amount - a.amount)
        : [],
    }))
    .sort((a, b) => b.amount - a.amount)
  const cardRows = cards
    .map((a) => {
      const by = [...spendByCategory(txs.filter((t) => t.accountId === a.id))]
      return {
        key: `a${a.id}`,
        c: a as { name: string; icon: string } | undefined,
        amount: by.reduce((s, [, amount]) => s + amount, 0),
        parts: by.map(([id, amount]) => ({ c: catMap.get(id), general: false, amount })).sort((x, y) => y.amount - x.amount),
      }
    })
    .filter((r) => r.amount > 0)
  // Cards sit beside Guilt-free, on the side Transportation is on; without Guilt-free, by amount like the rest.
  const guiltAt = categoryRows.findIndex((r) => /guilt/i.test(r.c?.name ?? ''))
  const transportAt = categoryRows.findIndex((r) => /transport/i.test(r.c?.name ?? ''))
  const at = transportAt >= 0 && transportAt < guiltAt ? guiltAt : guiltAt + 1
  const rows = guiltAt < 0 ? [...categoryRows, ...cardRows].sort((a, b) => b.amount - a.amount) : [...categoryRows.slice(0, at), ...cardRows, ...categoryRows.slice(at)]
  const maxRow = Math.max(0, ...rows.map((r) => r.amount))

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
            {rows.length === 0 ? (
              <EmptyState icon="🧭" title="No spending this month" text="Add expenses to see where your money goes." />
            ) : (
              <>
              <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">Spent</span>
                  <span className="block text-sm text-slate-500 dark:text-slate-400">{categoryRows.length} {categoryRows.length === 1 ? 'category' : 'categories'}</span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{fmt(spent)}</span>
                <ChevronDown size={18} className={`-mr-1 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
              </button>
              {open && <ul className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                {rows.map(({ key, c, amount, parts }) => (
                  <li key={key} className="px-4 py-3">
                    <div className="flex items-center gap-3">
                    <RowIcon icon={c?.icon ?? '❔'} small />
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
                      <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300">
                        {parts.map((p, j) => (
                          <li key={p.c?.id ?? j} className="flex gap-3">
                            <RowIcon icon={p.c?.icon ?? '❔'} small />
                            <span className="min-w-0 flex-1 truncate">{p.general ? `${p.c?.name ?? ''} (general)` : (p.c?.name ?? 'Uncategorised')}</span>
                            <span className="shrink-0 tabular-nums">{fmt(p.amount)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>}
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
