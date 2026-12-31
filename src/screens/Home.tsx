import { groupCategories } from '../lib/categories'
import { BillsCard } from '../components/BillsCard'
import { ActiveTrips } from '../components/Trips'
import { PayBackCard } from '../components/PayBackCard'
import { TransactionRow, entryLook } from '../components/TransactionRow'
import { Card, EmptyState, Header, MonthPicker, ProgressBar, RowIcon, SectionTitle, btnPrimary } from '../components/ui'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import { lastBackupAt } from '../lib/backup'
import { ArrowLeftRight, CloudOff, DatabaseBackup, X } from 'lucide-react'
import { hasUnsyncedChanges, isConnected, lastSyncAt, signInAgain, syncAgeLabel, useSyncStatus } from '../lib/sync'
import { useState } from 'react'
import { addDays, currentMonth, dayLabel, today } from '../lib/dates'
import { budgetSpend, byId, sortTransactions, sumOf, useAccounts, useBalances, useCategories, useMonthTransactions } from '../lib/hooks'
import { cardUse } from '../lib/cards'
import { budgetLines, inHalves, paidFrom } from '../lib/funds'
import { guiltFreeAccounts, guiltFreeAdded, guiltFreeExpenses } from '../lib/guiltFree'
import { coveredByOthers, useLoans } from '../lib/payBack'
import { formatMoney } from '../lib/money'
import { chooseType } from '../lib/addType'
import { navigate, switchTab } from '../lib/router'
import { useRemembered } from '../lib/remember'
import { useCurrency } from '../lib/settings'
import { openActivity } from './Transactions'

export default function Home({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const currency = useCurrency()
  const txs = useMonthTransactions(month)
  const categories = useCategories()
  // Split budgets carry over what's left in their fund (or from earlier halves), so they look at every transaction.
  const allTxs = useLiveQuery(() => (categories?.some((c) => c.split === 'half') ? db.transactions.toArray() : []), [categories])
  const accounts = useAccounts()
  const monthEnd = `${month}-31`
  const bal = useBalances(monthEnd < today() ? monthEnd : today())
  const txCount = useLiveQuery(() => db.transactions.count(), [])
  const loans = useLoans()
  const sync = useSyncStatus()
  const [hideBackup, setHideBackup] = useState(() => Number(sessionStorage.getItem('tbg.hideBackupNudge')) > 0)
  const [savedView, setView] = useRemembered<HomeView>('home.view', 'income')
  const upcoming = useLiveQuery(() => db.recurring.where('nextDate').between(today(), addDays(today(), 7), true, true).filter((r) => r.active).toArray(), [])
  if (!txs || !categories || !accounts || !bal || !loans) return <Header title="TBG Finance" />

  const catMap = byId(categories)
  const accMap = byId(accounts)
  const income = sumOf(txs, 'income')
  const spentBy = budgetSpend(txs)
  // What's left of this month's income: take out what left the accounts it landed in
  // (transfers to other accounts or funds, and spending paid from them).
  const incomeAccounts = new Set(txs.filter((t) => t.type === 'income').map((t) => t.accountId))
  const fromIncome = txs.filter((t) => incomeAccounts.has(t.type === 'expense' ? (t.asideFrom ?? t.accountId) : t.accountId))
  const toFunds = fromIncome.filter((t) => t.type === 'transfer' && !incomeAccounts.has(t.toAccountId!)).reduce((s, t) => s + t.amount, 0)
  const remaining = income - toFunds - sumOf(fromIncome, 'expense')
  // Guilt-free money is what was put in the guilt-free account. Without one, it's the income that wasn't moved.
  const freeAccounts = guiltFreeAccounts(accounts)
  // Guilt-free spending that another account paid back counts under Spent instead.
  const covered = coveredByOthers(loans, freeAccounts)
  const free = guiltFreeExpenses(txs, accounts, covered)
  const freeSpent = txs.reduce((s, t) => (free.has(t.id) ? s + t.amount - (covered.get(t.id) ?? 0) : s), 0)
  const freeTotal = freeAccounts.size > 0 ? guiltFreeAdded(txs, freeAccounts) : income - toFunds
  // Spent leaves out guilt-free spending, which the Guilt-free tab counts.
  const spentTxs = txs.filter((t) => t.type === 'expense' && (!free.has(t.id) || covered.has(t.id)))
  const spent = sumOf(txs, 'expense') - freeSpent
  const expenseCount = spentTxs.length
  // Categories paid from a fund count what's in the fund as what's left (it rolls over).
  const lines = budgetLines(categories, spentBy, bal.accounts, bal.balances, month, txs)
  // The budgets listed show the half we're in when split.
  const halfLineOf = new Map(inHalves(lines, allTxs ?? [], bal.accounts, month).map((l) => [l.c.id, l]))
  const ratio = (l: (typeof lines)[number]) => (l.budget > 0 ? l.spent / l.budget : l.spent > 0 ? Infinity : 0)
  // The budgets switched on for Home, in the Budgets order. Until any are, the four closest to their limit.
  const lineOf = new Map(lines.map((l) => [l.c.id, l]))
  const picked = groupCategories(categories)
    .flatMap((g) => [g.category, ...g.subs])
    .flatMap((c) => (c.onHome && lineOf.has(c.id) ? [lineOf.get(c.id)!] : []))
  const watch = (picked.length > 0 ? picked : [...lines].sort((a, b) => ratio(b) - ratio(a)).slice(0, 4)).map((l) => halfLineOf.get(l.c.id) ?? l)
  // Credit cards, less those with Show on Home off, as of the end of this month (or today). Without any, there's no Card tab.
  const cards = accounts.filter((a) => a.card && !a.archived && a.onHome !== false).map((a) => ({ a, ...cardUse(a, bal.balances.get(a.id) ?? 0) }))
  const cardSpent = cards.reduce((s, c) => s + c.spent, 0)
  const cardLimit = cards.reduce((s, c) => s + (c.limit ?? 0), 0)
  const cardAvailable = cards.reduce((s, c) => s + (c.available ?? 0), 0)
  /** What's available can be the big figure only when every card has a limit. */
  const showAvailable = cards.length > 0 && cards.every((c) => c.available !== undefined)
  const cardLabel = !showAvailable ? 'Spent' : cardAvailable < 0 ? 'Over the limit' : 'Available'
  const views = VIEWS.filter(([v]) => v !== 'card' || cards.length > 0)
  const view = views.some(([v]) => v === savedView) ? savedView : 'income'
  const recent = sortTransactions(txs).slice(0, 6)
  const fmt = (c: number) => formatMoney(c, currency)

  return (
    <>
      <Header title="TBG Finance" />
      <div className="space-y-5 px-4">
        <MonthPicker month={month} onChange={setMonth} />

        <section className="overflow-hidden rounded-3xl bg-linear-to-r from-[#1f3a9a] via-[#3f62c9] to-[#6f95ea] text-white shadow-xl shadow-[#162b67]/30 ring-1 ring-white/20">
          {/* Folder-style tabs: the chosen one is part of the card, the others sit lighter beside it. */}
          <div role="tablist" className={`grid ${views.length === 4 ? 'grid-cols-4' : 'grid-cols-3'}`}>
            {views.map(([v, label], i) => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={`py-3 text-sm font-semibold transition-colors ${
                  view === v
                    ? 'text-white'
                    : `bg-slate-50 text-[#2f55c4] hover:bg-white dark:bg-[#141f52] dark:text-[#9db3ef] dark:hover:bg-[#1a2760] ${i > 0 && views[i - 1][0] !== view ? 'border-l border-slate-200 dark:border-white/10' : ''}`
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div key={view} className="px-5 pb-5 pt-4 animate-[fade-in_0.2s_ease-out]">
          {view === 'income' && (
            <>
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-[#d8e6fc]">Balance left</p>
                <button onClick={() => navigate('/add/transfer')} className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold ring-1 ring-white/20 hover:bg-white/25 active:scale-95">
                  <ArrowLeftRight size={13} /> Transfer
                </button>
              </div>
              <p className="mt-1 text-4xl font-bold tracking-tight tabular-nums">{fmt(remaining)}</p>
              <dl className="mt-3 space-y-1 text-sm text-[#d8e6fc]">
                <div className="flex justify-between gap-3">
                  <dt>Funds this month:</dt>
                  <dd className="font-semibold tabular-nums text-white">{fmt(income)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>Moved to accounts:</dt>
                  <dd className="font-semibold tabular-nums text-white">{fmt(toFunds)}</dd>
                </div>
              </dl>
            </>
          )}
          {view === 'free' && (
            <>
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-[#d8e6fc]">Guilt-free</p>
                <button onClick={() => openActivity('free')} aria-label="View all guilt-free" className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold ring-1 ring-white/20 hover:bg-white/25 active:scale-95">
                  View all
                </button>
              </div>
              <p className="mt-1 text-4xl font-bold tracking-tight tabular-nums">{fmt(freeTotal - freeSpent)}</p>
              <p className="mt-2 text-sm text-[#d8e6fc]">
                {freeTotal > 0
                  ? `Left of ${fmt(freeTotal)} guilt-free`
                  : freeAccounts.size > 0
                    ? 'Nothing moved to guilt-free this month'
                    : income > 0
                      ? 'All funds moved to accounts'
                      : 'No funds yet this month'}
                {freeSpent > 0 && ` · ${fmt(freeSpent)} spent`}
              </p>
            </>
          )}
          {view === 'spent' && (
            <>
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-[#d8e6fc]">Spent this month</p>
                <button onClick={() => openActivity('spent')} aria-label="View all spent" className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold ring-1 ring-white/20 hover:bg-white/25 active:scale-95">
                  View all
                </button>
              </div>
              <p className="mt-1 text-4xl font-bold tracking-tight tabular-nums">{fmt(spent)}</p>
              <p className="mt-2 text-sm text-[#d8e6fc]">
                {expenseCount === 0 ? 'Nothing spent yet this month' : `${expenseCount} ${expenseCount === 1 ? 'expense' : 'expenses'}`}
                {/* Insights' Spent counts guilt-free spending too: say what's left out here. */}
                {freeSpent > 0 && ` · excl. ${fmt(freeSpent)} guilt-free`}
              </p>
            </>
          )}
          {view === 'card' && (
            <>
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 truncate text-sm text-[#d8e6fc]">{cardLabel} on {cards.length === 1 ? cards[0].a.name : 'credit cards'}</p>
                {cards.length === 1 && (
                  <button onClick={() => navigate(`/accounts/${cards[0].a.id}`)} aria-label={`View ${cards[0].a.name}`} className="shrink-0 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold ring-1 ring-white/20 hover:bg-white/25 active:scale-95">
                    View all
                  </button>
                )}
              </div>
              <p className="mt-1 text-4xl font-bold tracking-tight tabular-nums">{fmt(showAvailable ? Math.abs(cardAvailable) : cardSpent)}</p>
              {cards.length === 1 && cardLimit > 0 && (
                <>
                  <div className="mt-4">
                    <ProgressBar value={cardSpent} max={cardLimit} onDark />
                  </div>
                  <p className="mt-2 text-sm text-[#d8e6fc]">
                    {fmt(cardSpent)} spent of {fmt(cardLimit)}
                  </p>
                </>
              )}
              {cards.length > 1 && (
                <div className="mt-3 space-y-3">
                  {cards.map((c) => (
                    <button key={c.a.id} onClick={() => navigate(`/accounts/${c.a.id}`)} className="block w-full text-left text-sm text-[#d8e6fc]">
                      <span className="mb-1.5 flex justify-between gap-3">
                        <span className="min-w-0 truncate">{c.a.name}</span>
                        <span className="shrink-0 font-semibold tabular-nums text-white">{c.available === undefined ? fmt(c.spent) : c.available < 0 ? `${fmt(-c.available)} over limit` : fmt(c.available)}</span>
                      </span>
                      {c.limit !== undefined && <ProgressBar value={c.spent} max={c.limit} onDark />}
                      {c.available !== undefined && <span className="mt-1 block tabular-nums">{fmt(c.spent)} spent of {fmt(c.limit!)}</span>}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          </div>
        </section>

        {month === currentMonth() && <ActiveTrips />}

        {month === currentMonth() && <BillsCard />}

        {watch.length > 0 && (
          <div>
            <SectionTitle action={<button onClick={() => switchTab('/budgets')} className="text-sm font-medium text-accent">See all</button>}>
              Budgets
            </SectionTitle>
            <Card className="divide-y divide-slate-100 dark:divide-slate-800">
              {watch.map(({ c, spent: s, budget, left: rem, fund, period }) => {
                return (
                  <div key={c.id} className="flex items-center gap-3 px-4 py-3">
                    <RowIcon icon={c.icon} small />
                    <div className="min-w-0 flex-1">
                      <div className="mb-1.5 flex justify-between gap-2 text-sm">
                        <span className="truncate font-medium">{c.name}</span>
                        <span className={`shrink-0 tabular-nums ${rem < 0 ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}`}>
                          {rem < 0 ? `${fmt(-rem)} ${fund && !c.budget ? 'short' : 'over'}` : `${fmt(rem)} left`}{period ? ` · ${period}` : ''}
                        </span>
                      </div>
                      <ProgressBar value={s} max={budget} />
                    </div>
                  </div>
                )
              })}
            </Card>
          </div>
        )}

        {month === currentMonth() && <PayBackCard />}

        {isConnected() && sync.phase === 'signin' && (hasUnsyncedChanges() || Date.now() - lastSyncAt() > 15 * 60_000) && (
          <Card className="flex items-center gap-3 p-3 pl-4">
            <CloudOff size={20} className="shrink-0 text-amber-600 dark:text-amber-400" />
            <p className="flex-1 text-sm">
              <span className="font-medium">{hasUnsyncedChanges() ? 'You have changes to sync.' : 'Get the latest from your other devices.'}</span>{' '}
              <span className="text-slate-500 dark:text-slate-400">{syncAgeLabel(lastSyncAt())}</span>
            </p>
            <button onClick={() => signInAgain('/')} className="rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-white hover:bg-primary-hover">
              Sync
            </button>
          </Card>
        )}

        {/* Synced to Google Drive in the last week: the data is safe there, so no backup nudge. */}
        {!hideBackup && !(isConnected() && Date.now() - lastSyncAt() < 7 * 86_400_000) && (txCount ?? 0) >= 20 && Date.now() - lastBackupAt() > 30 * 86_400_000 && (
          <Card className="flex items-center gap-3 p-3 pl-4">
            <DatabaseBackup size={20} className="shrink-0 text-amber-600 dark:text-amber-400" />
            <button onClick={() => navigate('/settings/data')} className="flex-1 text-left text-sm">
              <span className="block font-medium">{lastBackupAt() ? 'Time for a new backup' : 'Not backed up yet'}</span>
              <span className="block font-semibold text-accent">Back up now</span>
            </button>
            <button
              aria-label="Hide for now"
              onClick={() => {
                sessionStorage.setItem('tbg.hideBackupNudge', '1')
                setHideBackup(true)
              }}
              className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X size={16} />
            </button>
          </Card>
        )}

        {month === currentMonth() && upcoming && upcoming.length > 0 && (
          <div>
            <SectionTitle action={<button onClick={() => navigate('/settings/recurring')} className="text-sm font-medium text-accent">Manage</button>}>
              Upcoming · next 7 days
            </SectionTitle>
            <Card className="divide-y divide-slate-100 dark:divide-slate-800">
              {upcoming.map((r) => {
                const look = entryLook(r, catMap.get(r.categoryId), accMap.get(r.accountId), r.toAccountId !== undefined ? accMap.get(r.toAccountId) : undefined)
                return (
                  <div key={r.id} className="flex items-center gap-3 px-4 py-3">
                    <RowIcon icon={look.icon} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{look.title}</p>
                      <p className="truncate text-sm text-slate-500 dark:text-slate-400">{[dayLabel(r.nextDate), r.type === 'transfer' ? look.detail : null].filter(Boolean).join(' · ')}</p>
                    </div>
                    <span className={`shrink-0 font-semibold tabular-nums ${look.amountClass}`}>{formatMoney(look.amount, currency, look.signDisplay)}</span>
                  </div>
                )
              })}
            </Card>
          </div>
        )}

        <div>
          <SectionTitle action={recent.length > 0 && <button onClick={() => openActivity()} className="text-sm font-medium text-accent">See all</button>}>
            Recent
          </SectionTitle>
          <Card className="overflow-hidden">
            {recent.length === 0 ? (
              <EmptyState
                icon="🧾"
                title="No transactions this month"
                text="Log your first expense or income to get started."
                action={<button className={btnPrimary} onClick={chooseType}>Add transaction</button>}
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {recent.map((t) => (
                  <TransactionRow key={t.id} tx={t} category={catMap.get(t.categoryId)} account={accMap.get(t.accountId)} toAccount={t.toAccountId !== undefined ? accMap.get(t.toAccountId) : undefined} currency={currency} showDate detail={paidFrom(t, accMap)} />
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  )
}

type HomeView = 'income' | 'spent' | 'free' | 'card'

const VIEWS: [HomeView, string][] = [
  ['income', 'Funds'],
  ['spent', 'Spent'],
  ['free', 'Guilt-free'],
  ['card', 'Card'],
]
