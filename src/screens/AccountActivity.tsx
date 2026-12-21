import { withFullNames } from '../lib/categories'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Plus } from 'lucide-react'
import { TransactionRow } from '../components/TransactionRow'
import { Card, EmptyState, Header, SectionTitle, btnPrimary, btnSecondary } from '../components/ui'
import { db, type Transaction } from '../lib/db'
import { monthLabel, today } from '../lib/dates'
import { accountDelta, byId, computeBalances, sortTransactions, txsTouching, useAccounts, useCategories } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { paidFrom } from '../lib/funds'
import { cardUse } from '../lib/cards'
import { CardUse } from '../components/CardsCard'
import { navigate } from '../lib/router'
import { useCurrency } from '../lib/settings'

const PAGE = 100

/** One account's statement: its balance, and every transaction in or out with the balance after each. */
export default function AccountActivity({ id }: { id: number }) {
  const currency = useCurrency()
  const accounts = useAccounts()
  const categories = useCategories()
  // A bank's statement covers its funds too.
  const txs = useLiveQuery(async () => {
    const ids = [id, ...(await db.accounts.toArray()).filter((a) => a.parentId === id).map((a) => a.id)]
    return txsTouching(ids)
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

  const catMap = byId(withFullNames(categories))
  const accMap = byId(accounts)
  const now = today()
  const funds = accounts.filter((a) => a.parentId === id)
  const members = [account, ...funds]
  const memberIds = new Set(members.map((a) => a.id))
  const own = computeBalances(members, txs)
  const balance = members.reduce((s, a) => s + (own.get(a.id) ?? 0), 0)
  const opening = members.some((a) => a.openingBalance !== undefined) ? members.reduce((s, a) => s + (a.openingBalance ?? 0), 0) : undefined
  const bank = account.parentId !== undefined ? accounts.find((a) => a.id === account.parentId) : undefined
  const sorted = sortTransactions(txs)
  const upcoming = sorted.filter((t) => t.date > now).reverse()
  const past = sorted.filter((t) => t.date <= now)

  // Walk back from today's balance to get the balance after each transaction.
  let running = balance
  const rows = past.map((t) => {
    const after = running
    running -= accountDelta(t, memberIds)
    return { t, after }
  })
  const visible = rows.slice(0, shown)
  const groups: { month: string; items: typeof rows; inn: number; out: number }[] = []
  for (const r of visible) {
    const month = r.t.date.slice(0, 7)
    let g = groups.at(-1)
    if (g?.month !== month) groups.push((g = { month, items: [], inn: 0, out: 0 }))
    g.items.push(r)
    const d = accountDelta(r.t, memberIds)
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
      forAccount={memberIds}
      balanceAfter={after}
      detail={t.asideFrom !== undefined ? [t.note ? catMap.get(t.categoryId)?.name : null, paidFrom(t, accMap)].filter(Boolean).join(' · ') : undefined}
    />
  )

  return (
    <>
      <Header
        title={`${account.icon} ${account.name}`}
        back="/insights"
        right={
          <button aria-label="Add transaction" onClick={() => navigate('/add')} className="rounded-full p-2 text-accent hover:bg-soft">
            <Plus size={22} />
          </button>
        }
      />
      <div className="space-y-5 px-4">
        <Card className="p-5">
          <p className="text-sm text-slate-500 dark:text-slate-400">{bank ? `Fund in ${bank.icon} ${bank.name} · ` : ''}Balance today</p>
          <p className={`mt-1 text-4xl font-bold tracking-tight tabular-nums ${balance < 0 ? 'text-rose-600 dark:text-rose-400' : ''}`}>{formatMoney(balance, currency)}</p>
          {account.card && <div className="mt-3"><CardUse {...cardUse(account, balance)} currency={currency} /></div>}
          {funds.length > 0 ? (
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">The total of its {funds.length} {funds.length === 1 ? 'fund' : 'funds'}.</p>
          ) : account.openingBalance === undefined ? (
            <button onClick={() => navigate('/settings/accounts')} className="mt-3 text-left text-sm">
              <span className="text-slate-500 dark:text-slate-400">Doesn't match your bank? </span>
              <span className="font-semibold text-accent">Set the current balance →</span>
            </button>
          ) : (
            <button onClick={() => navigate('/settings/accounts')} className="mt-3 text-sm font-medium text-accent">
              Adjust balance
            </button>
          )}
        </Card>

        {funds.length > 0 && (
          <div>
            <SectionTitle>Funds</SectionTitle>
            <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
              {funds.map((f) => {
                const v = own.get(f.id) ?? 0
                return (
                  <button key={f.id} onClick={() => navigate(`/accounts/${f.id}`)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <span className="text-lg">{f.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{f.name}</span>
                    </span>
                    <span className={`shrink-0 font-semibold tabular-nums ${v < 0 ? 'text-rose-600 dark:text-rose-400' : ''}`}>{formatMoney(v, currency)}</span>
                  </button>
                )
              })}
            </Card>
          </div>
        )}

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
        {opening !== undefined && rows.length > 0 && rows.length <= shown && (
          <p className="pb-4 text-center text-xs text-slate-500 dark:text-slate-400">Starting balance {formatMoney(opening, currency)}</p>
        )}
      </div>
    </>
  )
}
