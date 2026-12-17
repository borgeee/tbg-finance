import { TransactionRow } from '../components/TransactionRow'
import { Card, EmptyState, Header, MonthPicker, btnPrimary } from '../components/ui'
import type { Transaction } from '../lib/db'
import { dayLabel } from '../lib/dates'
import { byId, sortTransactions, useAccounts, useCategories, useMonthTransactions } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { navigate } from '../lib/router'
import { useCurrency } from '../lib/settings'

export default function Transactions({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const currency = useCurrency()
  const txs = useMonthTransactions(month)
  const categories = useCategories()
  const accounts = useAccounts()
  if (!txs || !categories || !accounts) return <Header title="Activity" />

  const catMap = byId(categories)
  const accMap = byId(accounts)
  const groups: { date: string; items: Transaction[] }[] = []
  for (const t of sortTransactions(txs)) {
    const last = groups.at(-1)
    if (last?.date === t.date) last.items.push(t)
    else groups.push({ date: t.date, items: [t] })
  }

  return (
    <>
      <Header title="Activity" />
      <div className="space-y-5 px-4">
        <MonthPicker month={month} onChange={setMonth} />
        {groups.length === 0 ? (
          <Card>
            <EmptyState
              icon="📭"
              title="Nothing here yet"
              text="Transactions you add for this month will show up here."
              action={<button className={btnPrimary} onClick={() => navigate('/add')}>Add transaction</button>}
            />
          </Card>
        ) : (
          groups.map(({ date, items }) => {
            const net = items.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0)
            return (
              <div key={date}>
                <div className="flex justify-between px-1 pb-2 text-sm font-semibold text-slate-500 dark:text-slate-400">
                  <span>{dayLabel(date)}</span>
                  <span className="tabular-nums">{formatMoney(net, currency, 'exceptZero')}</span>
                </div>
                <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
                  {items.map((t) => (
                    <TransactionRow key={t.id} tx={t} category={catMap.get(t.categoryId)} account={accMap.get(t.accountId)} currency={currency} />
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
