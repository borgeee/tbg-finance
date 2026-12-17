import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Plus } from 'lucide-react'
import { TransactionRow } from '../components/TransactionRow'
import { Card, EmptyState, Header, SectionTitle, btnPrimary, btnSecondary } from '../components/ui'
import { db, type Transaction } from '../lib/db'
import { monthLabel, today } from '../lib/dates'
import { accountDelta, byId, computeBalances, sortTransactions, useAccounts, useCategories } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { navigate } from '../lib/router'
import { useCurrency } from '../lib/settings'

const PAGE = 100

/** One account's statement: its balance, and every transaction in or out with the balance after each. */
export default function AccountActivity({ id }: { id: number }) {
  const currency = useCurrency()
  const accounts = useAccounts()
  const categories = useCategories()
  const txs = useLiveQuery(async () => {
    const [from, to] = await Promise.all([db.transactions.where('accountId').equals(id).toArray(), db.transactions.where('toAccountId').equals(id).toArray()])
    const seen = new Set<number>()
    return [...from, ...to].filter((t) => !seen.has(t.id) && seen.add(t.id))
  }, [id])
  const [shown, setShown] = useState(PAGE)

  if (!accounts || !categories || !txs) return <Header title="Account" back="/insights" />
  const account = accounts.find((a) => a.id === id)
  if (!account)
    return (
      <>
        <Header title="Not found" back="/insights" />
        <p className="px-4 text-slate-500">This account no longer exists.</p>
      </>
    )

  const catMap = byId(categories)
  const accMap = byId(accounts)
  const now = today()
  const balance = computeBalances([account], txs).get(id) ?? 0
  const sorted = sortTransactions(txs)
  const upcoming = sorted.filter((t) => t.date > now).reverse()
  const past = sorted.filter((t) => t.date <= now)

  // Walk back from today's balance to get the balance after each transaction.
  let running = balance
  const rows = past.map((t) => {
    const after = running
    running -= accountDelta(t, id)
    return { t, after }
  })
  const visible = rows.slice(0, shown)
  const groups: { month: string; items: typeof rows; inn: number; out: number }[] = []
  for (const r of visible) {
    const month = r.t.date.slice(0, 7)
    let g = groups.at(-1)
    if (g?.month !== month) groups.push((g = { month, items: [], inn: 0, out: 0 }))
    g.items.push(r)
    const d = accountDelta(r.t, id)
    if (d > 0) g.inn += d
    else g.out -= d
  }

  const row = (t: Transaction, after?: number) => (
    <TransactionRow
      key={t.id}
      tx={t}
      category={catMap.get(t.categoryId)}
      account={accMap.get(t.accountId)}
      toAccount={t.toAccountId !== undefined ? accMap.get(t.toAccountId) : undefined}
      currency={currency}
      showDate
      forAccount={id}
      balanceAfter={after}
    />
  )

  return (
    <>
      <Header
        title={`${account.icon} ${account.name}`}
        back="/insights"
        right={
          <button aria-label="Add transaction" onClick={() => navigate('/add')} className="rounded-full p-2 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40">
            <Plus size={22} />
          </button>
        }
      />
      <div className="space-y-5 px-4">
        <Card className="p-5">
          <p className="text-sm text-slate-500 dark:text-slate-400">Balance today</p>
          <p className={`mt-1 text-4xl font-bold tracking-tight tabular-nums ${balance < 0 ? 'text-rose-600 dark:text-rose-400' : ''}`}>{formatMoney(balance, currency)}</p>
          {account.openingBalance === undefined ? (
            <button onClick={() => navigate('/settings/accounts')} className="mt-3 text-left text-sm">
              <span className="text-slate-500 dark:text-slate-400">Doesn't match your bank? </span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">Set the current balance →</span>
            </button>
          ) : (
            <button onClick={() => navigate('/settings/accounts')} className="mt-3 text-sm font-medium text-emerald-600 dark:text-emerald-400">
              Adjust balance
            </button>
          )}
        </Card>

        {upcoming.length > 0 && (
          <div>
            <SectionTitle>Scheduled</SectionTitle>
            <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">{upcoming.map((t) => row(t))}</Card>
          </div>
        )}

        {rows.length === 0 && upcoming.length === 0 ? (
          <Card>
            <EmptyState icon={account.icon} title="Nothing here yet" text="Income, spending and transfers for this account will show up here." action={<button className={btnPrimary} onClick={() => navigate('/add')}>Add transaction</button>} />
          </Card>
        ) : (
          groups.map((g) => (
            <div key={g.month}>
              <SectionTitle
                action={
                  <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    in {formatMoney(g.inn, currency)} · out {formatMoney(g.out, currency)}
                  </span>
                }
              >
                {monthLabel(g.month)}
              </SectionTitle>
              <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">{g.items.map((r) => row(r.t, r.after))}</Card>
            </div>
          ))
        )}

        {rows.length > shown && (
          <button onClick={() => setShown((n) => n + PAGE)} className={`${btnSecondary} w-full`}>
            Show older
          </button>
        )}
        {account.openingBalance !== undefined && rows.length > 0 && rows.length <= shown && (
          <p className="pb-4 text-center text-xs text-slate-500 dark:text-slate-400">Starting balance {formatMoney(account.openingBalance, currency)}</p>
        )}
      </div>
    </>
  )
}
