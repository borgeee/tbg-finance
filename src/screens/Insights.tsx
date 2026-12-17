import { useLiveQuery } from 'dexie-react-hooks'
import { MonthlyChart } from '../components/MonthlyChart'
import { Card, CategoryIcon, EmptyState, Header, MonthPicker, SectionTitle } from '../components/ui'
import { db } from '../lib/db'
import { currentMonth, shiftMonth, shortMonthLabel } from '../lib/dates'
import { byId, spendByCategory, sumOf, useCategories } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { useCurrency } from '../lib/settings'
import { AccountsCard } from '../components/AccountsCard'

const MONTHS = 6

export default function Insights({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const currency = useCurrency()
  const categories = useCategories()
  const first = shiftMonth(month, -(MONTHS - 1))
  const range = useLiveQuery(() => db.transactions.where('date').between(`${first}-01`, `${month}-31`, true, true).toArray(), [first, month])
  if (!range || !categories) return <Header title="Insights" />

  const catMap = byId(categories)
  const months = Array.from({ length: MONTHS }, (_, i) => shiftMonth(first, i))
  const totals = months.map((m) => {
    const t = range.filter((x) => x.date.startsWith(m))
    return { month: m, income: sumOf(t, 'income'), spent: sumOf(t, 'expense') }
  })
  const txs = range.filter((x) => x.date.startsWith(month))
  const spent = sumOf(txs, 'expense')
  const prevSpent = totals[MONTHS - 2].spent
  const change = prevSpent > 0 ? (spent - prevSpent) / prevSpent : null
  const rows = [...spendByCategory(txs)].map(([id, amount]) => ({ c: catMap.get(id), amount })).sort((a, b) => b.amount - a.amount)
  const maxRow = rows[0]?.amount ?? 0

  const [y, m] = month.split('-').map(Number)
  const daysInMonth = new Date(y, m, 0).getDate()
  const daysSoFar = month === currentMonth() ? new Date().getDate() : month > currentMonth() ? 0 : daysInMonth
  const perDay = daysSoFar ? Math.round(spent / daysSoFar) : 0
  const fmt = (c: number) => formatMoney(c, currency)
  const hasHistory = totals.some((t) => t.income || t.spent)

  return (
    <>
      <Header title="Insights" />
      <div className="space-y-5 px-4">
        <MonthPicker month={month} onChange={setMonth} />

        <div className="grid grid-cols-3 gap-3">
          <Card className="p-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">Spent</p>
            <p className="mt-0.5 truncate font-semibold tabular-nums">{fmt(spent)}</p>
            {change !== null && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {change === 0 ? 'Same as' : `${change > 0 ? '▲' : '▼'} ${Math.abs(Math.round(change * 100))}% vs`} {shortMonthLabel(shiftMonth(month, -1))}
              </p>
            )}
          </Card>
          <Card className="p-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">Per day</p>
            <p className="mt-0.5 truncate font-semibold tabular-nums">{fmt(perDay)}</p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{daysSoFar ? `over ${daysSoFar} days` : 'not started'}</p>
          </Card>
          <Card className="p-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">Top category</p>
            <p className="mt-0.5 truncate font-semibold">{rows[0]?.c ? `${rows[0].c.icon} ${rows[0].c.name}` : '—'}</p>
            {rows[0] && spent > 0 && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{Math.round((rows[0].amount / spent) * 100)}% of spending</p>}
          </Card>
        </div>

        <div>
          <SectionTitle>Where it went</SectionTitle>
          <Card className="overflow-hidden">
            {rows.length === 0 ? (
              <EmptyState icon="🧭" title="No spending this month" text="Add expenses to see where your money goes." />
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map(({ c, amount }, i) => (
                  <li key={c?.id ?? i} className="flex items-center gap-3 px-4 py-3">
                    <CategoryIcon icon={c?.icon ?? '❔'} color={c?.color ?? '#64748b'} size={32} />
                    <div className="min-w-0 flex-1">
                      <div className="mb-1.5 flex justify-between gap-2 text-sm">
                        <span className="truncate font-medium">{c?.name ?? 'Uncategorised'}</span>
                        <span className="shrink-0 tabular-nums">
                          <span className="font-semibold">{fmt(amount)}</span>
                          <span className="ml-1.5 text-slate-500 dark:text-slate-400">{Math.round((amount / spent) * 100)}%</span>
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800">
                        <div className="h-full rounded-[4px] bg-[#059669] dark:bg-[#10b981]" style={{ width: `${(amount / maxRow) * 100}%` }} />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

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
