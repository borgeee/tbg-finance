import { withFullNames } from '../lib/categories'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Plus } from 'lucide-react'
import { DayGroup, NothingToday, useDays } from '../components/DayGroup'
import { TransactionRow } from '../components/TransactionRow'
import { Card, EmptyState, Header, RowIcon, SectionTitle, btnPrimary, btnSecondary } from '../components/ui'
import { db, type Transaction } from '../lib/db'
import { monthLabel, today } from '../lib/dates'
import { accountDelta, byId, computeBalances, sortTransactions, txsTouching, useAccounts, useCategories } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { externalIn, paidFrom } from '../lib/funds'
import { cardUse } from '../lib/cards'
import { CardBills } from '../components/CardBills'
import { PayBackCard } from '../components/PayBackCard'
import { CardUse } from '../components/CardsCard'
import { chooseType } from '../lib/addType'
import { navigate } from '../lib/router'
import { useCurrency } from '../lib/settings'

/** Dates listed at a time under Show more. */
const PAGE = 60
/** How many earlier dates show under today before Show more. */
const RECENT_DAYS = 3

/** One account's statement: its balance, today's transactions with the balance after each, and earlier dates under Show more. */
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
  const days = useDays(`account.${id}`)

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

  const external = members.reduce((s, a) => s + externalIn(a), 0)
  // Walk back from today's balance to get the balance after each transaction.
  let running = balance
  const rows = past.map((t) => {
    const after = running
    running -= accountDelta(t, memberIds)
    return { t, after }
  })
  const byDay: { date: string; items: typeof rows; net: number }[] = []
  /** What came in and went out each month. */
  const flow = new Map<string, { inn: number; out: number }>()
  for (const r of rows) {
    const d = accountDelta(r.t, memberIds)
    let g = byDay.at(-1)
    if (g?.date !== r.t.date) byDay.push((g = { date: r.t.date, items: [], net: 0 }))
    g.items.push(r)
    g.net += d
    const m = r.t.date.slice(0, 7)
    const f = flow.get(m) ?? { inn: 0, out: 0 }
    if (d > 0) f.inn += d
    else f.out -= d
    flow.set(m, f)
  }
  const todays = byDay.find((g) => g.date === now)
  const earlier = byDay.filter((g) => g.date !== now)
  const months: { month: string; list: typeof earlier }[] = []
  for (const g of earlier.slice(0, shown)) {
    const month = g.date.slice(0, 7)
    if (months.at(-1)?.month !== month) months.push({ month, list: [] })
    months.at(-1)!.list.push(g)
  }

  const row = (t: Transaction, after?: number) => (
    <TransactionRow
      key={t.id}
      tx={t}
      category={catMap.get(t.categoryId)}
      account={accMap.get(t.accountId)}
      toAccount={t.toAccountId !== undefined ? accMap.get(t.toAccountId) : undefined}
      currency={currency}
      showDate={after === undefined}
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
          <button aria-label="Add transaction" onClick={chooseType} className="rounded-full p-2 text-accent hover:bg-soft">
            <Plus size={22} />
          </button>
        }
      />
      <div className="space-y-5 px-4">
        <Card className="p-5">
          <p className="text-sm text-slate-500 dark:text-slate-400">{bank ? `Fund in ${bank.icon} ${bank.name} · ` : ''}{!account.card ? 'Balance today' : balance < 0 ? 'You owe' : balance > 0 ? 'Overpaid' : 'Nothing owed'}</p>
          <p className={`mt-1 text-4xl font-bold tracking-tight tabular-nums ${balance < 0 && !account.card ? 'text-rose-600 dark:text-rose-400' : ''}`}>{formatMoney(account.card ? Math.abs(balance) : balance, currency)}</p>
          {account.card && <div className="mt-3"><CardUse {...cardUse(account, balance)} currency={currency} /></div>}
          {funds.length > 0 ? (
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">The total of its {funds.length} {funds.length === 1 ? 'fund' : 'funds'}.</p>
          ) : account.openingBalance === undefined ? (
            <button onClick={() => navigate('/settings/accounts')} className="mt-3 text-sm font-medium text-accent">
              Set start balance
            </button>
          ) : (
            <button onClick={() => navigate('/settings/accounts')} className="mt-3 text-sm font-medium text-accent">
              Edit start balance
            </button>
          )}
        </Card>

        <PayBackCard accountIds={memberIds} />

        {account.card && <CardBills card={account} categories={categories} txs={txs} currency={currency} />}

        {funds.length > 0 && (
          <div>
            <SectionTitle>Funds</SectionTitle>
            <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
              {funds.map((f) => {
                const v = own.get(f.id) ?? 0
                return (
                  <button key={f.id} onClick={() => navigate(`/accounts/${f.id}`)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <RowIcon icon={f.icon} />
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
            <EmptyState icon={account.icon} title="Nothing here yet" text="Income, spending and transfers for this account will show up here." action={<button className={btnPrimary} onClick={chooseType}>Add transaction</button>} />
          </Card>
        ) : (
          <>
            {todays ? (
              <DayGroup date={now} count={todays.items.length} total={formatMoney(todays.net, currency, 'exceptZero')}>{todays.items.map((r) => row(r.t, r.after))}</DayGroup>
            ) : (
              earlier.length === 0 && <NothingToday />
            )}
            {/* The last few days show too, so it never opens on an empty page; Show more lists every date. */}
            {!days.more &&
              earlier.slice(0, RECENT_DAYS).map((g) => (
                <DayGroup key={g.date} date={g.date} count={g.items.length} total={formatMoney(g.net, currency, 'exceptZero')}>
                  {g.items.map((r) => row(r.t, r.after))}
                </DayGroup>
              ))}
            {days.more &&
              months.map(({ month, list }) => (
                <div key={month}>
                  <SectionTitle
                    action={
                      <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        in {formatMoney(flow.get(month)!.inn, currency)} · out {formatMoney(flow.get(month)!.out, currency)}
                      </span>
                    }
                  >
                    {monthLabel(month)}
                  </SectionTitle>
                  <div className="space-y-3">
                    {list.map((g) => (
                      <DayGroup key={g.date} date={g.date} count={g.items.length} total={formatMoney(g.net, currency, 'exceptZero')} open={days.isOpen(g.date)} onToggle={() => days.toggle(g.date)}>
                        {g.items.map((r) => row(r.t, r.after))}
                      </DayGroup>
                    ))}
                  </div>
                </div>
              ))}
          </>
        )}

        {days.more && earlier.length > shown && (
          <button onClick={() => setShown((n) => n + PAGE)} className={`${btnSecondary} w-full`}>
            Show older
          </button>
        )}
        {opening !== undefined && rows.length > 0 && (days.more || earlier.length <= RECENT_DAYS) && earlier.length <= shown && (
          <p className="pb-4 text-center text-xs text-slate-500 dark:text-slate-400">Start balance {formatMoney(opening - external, currency)}{external !== 0 && ` · External fund ${formatMoney(external, currency)}`}</p>
        )}
        {(days.more || earlier.length > RECENT_DAYS) && (
          <button onClick={() => days.setMore(!days.more)} className={`${btnSecondary} w-full`}>{days.more ? 'Show less' : 'Show more'}</button>
        )}
      </div>
    </>
  )
}
