import { groupCategories } from '../lib/categories'
import { TransactionRow, entryLook } from '../components/TransactionRow'
import { Card, CategoryIcon, EmptyState, Header, MonthPicker, ProgressBar, SectionTitle, btnPrimary } from '../components/ui'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import { lastBackupAt } from '../lib/backup'
import { ArrowLeftRight, CloudOff, DatabaseBackup, X } from 'lucide-react'
import { hasUnsyncedChanges, isConnected, lastSyncAt, signInAgain, syncAgeLabel, useSyncStatus } from '../lib/sync'
import { useState } from 'react'
import { addDays, currentMonth, daysLeftInMonth, dayLabel, today } from '../lib/dates'
import { byId, sortTransactions, spendByCategory, sumOf, useAccounts, useBalances, useCategories, useMonthTransactions } from '../lib/hooks'
import { budgetLines, paidFrom } from '../lib/funds'
import { dueLabel, loadDueSoon } from '../lib/due'
import { guiltFreeAccounts, guiltFreeAdded, guiltFreeExpenses } from '../lib/guiltFree'
import { formatMoney } from '../lib/money'
import { navigate, switchTab } from '../lib/router'
import { useCurrency } from '../lib/settings'
import { openActivity } from './Transactions'

export default function Home({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const currency = useCurrency()
  const txs = useMonthTransactions(month)
  const categories = useCategories()
  const accounts = useAccounts()
  const monthEnd = `${month}-31`
  const bal = useBalances(monthEnd < today() ? monthEnd : today())
  const txCount = useLiveQuery(() => db.transactions.count(), [])
  const sync = useSyncStatus()
  const [hideBackup, setHideBackup] = useState(() => Number(sessionStorage.getItem('tbg.hideBackupNudge')) > 0)
  const [view, setView] = useState<HomeView>(() => (localStorage.getItem('tbg.homeView') as HomeView) || 'left')
  const pickView = (v: HomeView) => {
    setView(v)
    localStorage.setItem('tbg.homeView', v)
  }
  const upcoming = useLiveQuery(() => db.recurring.where('nextDate').between(today(), addDays(today(), 7), true, true).filter((r) => r.active).toArray(), [])
  const due = useLiveQuery(loadDueSoon, [])
  if (!txs || !categories || !accounts || !bal) return <Header title="TBG Finance" />

  const catMap = byId(categories)
  const accMap = byId(accounts)
  const income = sumOf(txs, 'income')
  const spentBy = spendByCategory(txs)
  // What's left of this month's income: take out what left the accounts it landed in
  // (transfers to other accounts or funds, and spending paid from them).
  const incomeAccounts = new Set(txs.filter((t) => t.type === 'income').map((t) => t.accountId))
  const fromIncome = txs.filter((t) => incomeAccounts.has(t.accountId))
  const toFunds = fromIncome.filter((t) => t.type === 'transfer' && !incomeAccounts.has(t.toAccountId!)).reduce((s, t) => s + t.amount, 0)
  const remaining = income - toFunds - sumOf(fromIncome, 'expense')
  // Guilt-free money is what was put in the guilt-free account. Without one, it's the income that wasn't moved.
  const freeAccounts = guiltFreeAccounts(accounts)
  const free = guiltFreeExpenses(txs, accounts)
  const freeSpent = sumOf(txs.filter((t) => free.has(t.id)), 'expense')
  const freeTotal = freeAccounts.size > 0 ? guiltFreeAdded(txs, freeAccounts) : income - toFunds
  // Spent leaves out guilt-free spending, which the Guilt-free tab counts.
  const spentTxs = txs.filter((t) => t.type === 'expense' && !free.has(t.id))
  const spent = sumOf(spentTxs, 'expense')
  const expenseCount = spentTxs.length
  // Categories paid from a fund count what's in the fund as what's left (it rolls over).
  const lines = budgetLines(categories, spentBy, bal.accounts, bal.balances)
  const totalBudget = lines.reduce((s, l) => s + l.budget, 0)
  const budgetSpent = lines.reduce((s, l) => s + l.spent, 0)
  const left = totalBudget - budgetSpent
  const daysLeft = daysLeftInMonth(month)
  const ratio = (l: (typeof lines)[number]) => (l.budget > 0 ? l.spent / l.budget : l.spent > 0 ? Infinity : 0)
  // The budgets switched on for Home, in the Budgets order. Until any are, the four closest to their limit.
  const lineOf = new Map(lines.map((l) => [l.c.id, l]))
  const picked = groupCategories(categories)
    .flatMap((g) => [g.category, ...g.subs])
    .flatMap((c) => (c.onHome && lineOf.has(c.id) ? [lineOf.get(c.id)!] : []))
  const watch = picked.length > 0 ? picked : [...lines].sort((a, b) => ratio(b) - ratio(a)).slice(0, 4)
  const recent = sortTransactions(txs).slice(0, 6)
  const fmt = (c: number) => formatMoney(c, currency)

  return (
    <>
      <Header title="TBG Finance" />
      <div className="space-y-5 px-4">
        <MonthPicker month={month} onChange={setMonth} />

        <section className="overflow-hidden rounded-3xl bg-linear-to-r from-[#1f3a9a] via-[#3f62c9] to-[#6f95ea] text-white shadow-xl shadow-[#162b67]/30 ring-1 ring-white/20">
          {/* Folder-style tabs: the chosen one is part of the card, the others sit lighter beside it. */}
          <div role="tablist" className="grid grid-cols-4">
            {VIEWS.map(([v, label], i) => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                onClick={() => pickView(v)}
                className={`py-3 text-sm font-semibold transition-colors ${
                  view === v
                    ? 'text-white'
                    : `bg-slate-50 text-[#2f55c4] hover:bg-white dark:bg-[#141f52] dark:text-[#9db3ef] dark:hover:bg-[#1a2760] ${i > 0 && VIEWS[i - 1][0] !== view ? 'border-l border-slate-200 dark:border-white/10' : ''}`
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div key={view} className="px-5 pb-5 pt-4 animate-[fade-in_0.2s_ease-out]">
          {view === 'left' && totalBudget > 0 && (
            <>
              <p className="text-sm text-[#d8e6fc]">{left >= 0 ? 'Budget' : 'Over budget by'}</p>
              <p className="mt-1 text-4xl font-bold tracking-tight tabular-nums">{fmt(Math.abs(left))}</p>
              <div className="mt-4">
                <ProgressBar value={budgetSpent} max={totalBudget} onDark />
              </div>
              <p className="mt-2 text-sm text-[#d8e6fc]">
                {fmt(budgetSpent)} of {fmt(totalBudget)} budgeted
                {daysLeft > 0 && ` · ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`}
              </p>
            </>
          )}
          {view === 'left' && totalBudget === 0 && (
            <>
              <p className="text-sm text-[#d8e6fc]">Budget</p>
              <p className="mt-1 text-lg font-semibold">No monthly budgets yet</p>
              <button onClick={() => switchTab('/budgets')} className="mt-4 rounded-xl bg-white/15 px-3 py-2 text-sm font-semibold hover:bg-white/25">
                Set up monthly budgets →
              </button>
            </>
          )}
          {view === 'income' && (
            <>
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-[#d8e6fc]">Funds this month</p>
                <button onClick={() => navigate('/add/transfer')} className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold ring-1 ring-white/20 hover:bg-white/25 active:scale-95">
                  <ArrowLeftRight size={13} /> Transfer
                </button>
              </div>
              <p className="mt-1 text-4xl font-bold tracking-tight tabular-nums">{fmt(income)}</p>
              <dl className="mt-3 space-y-1 text-sm text-[#d8e6fc]">
                <div className="flex justify-between gap-3">
                  <dt>Moved to accounts:</dt>
                  <dd className="font-semibold tabular-nums text-white">{fmt(toFunds)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>Balance left:</dt>
                  <dd className="font-semibold tabular-nums text-white">{fmt(remaining)}</dd>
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
              </p>
            </>
          )}
          </div>
        </section>

        {watch.length > 0 && (
          <div>
            <SectionTitle action={<button onClick={() => switchTab('/budgets')} className="text-sm font-medium text-accent">See all</button>}>
              Budgets
            </SectionTitle>
            <Card className="divide-y divide-slate-100 dark:divide-slate-800">
              {watch.map(({ c, spent: s, budget, left: rem, fund }) => {
                return (
                  <div key={c.id} className="flex items-center gap-3 px-4 py-3">
                    <CategoryIcon icon={c.icon} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="mb-1.5 flex justify-between gap-2 text-sm">
                        <span className="truncate font-medium">{c.name}</span>
                        <span className={`shrink-0 tabular-nums ${rem < 0 ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}`}>
                          {rem < 0 ? `${fmt(-rem)} ${fund ? 'short' : 'over'}` : `${fmt(rem)} left`}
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

        {!hideBackup && (txCount ?? 0) >= 20 && Date.now() - lastBackupAt() > 30 * 86_400_000 && (
          <Card className="flex items-center gap-3 p-3 pl-4">
            <DatabaseBackup size={20} className="shrink-0 text-amber-600 dark:text-amber-400" />
            <button onClick={() => navigate('/settings/data')} className="flex-1 text-left text-sm">
              <span className="font-medium">{lastBackupAt() ? "It's been a while since your last backup." : "You haven't backed up yet."}</span>{' '}
              <span className="font-semibold text-accent">Back up now</span>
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

        {month === currentMonth() && due && due.length > 0 && (
          <div>
            <SectionTitle>Due soon</SectionTitle>
            <Card className="divide-y divide-slate-100 dark:divide-slate-800">
              {due.map((d) => (
                <div key={`${d.c.id}-${d.date}`} className="flex items-center gap-3 px-4 py-3">
                  <CategoryIcon icon={d.c.icon} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{d.c.name}</p>
                    <p className={`truncate text-sm ${d.days < 0 ? 'font-medium text-rose-600 dark:text-rose-400' : d.days <= 1 ? 'font-medium text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}>{dueLabel(d)}</p>
                  </div>
                  <button onClick={() => db.categories.update(d.c.id, { duePaid: d.date })} aria-label={`Mark ${d.c.name} as paid`} className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold text-accent ring-1 ring-accent/40 hover:bg-soft">
                    Paid
                  </button>
                </div>
              ))}
            </Card>
          </div>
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
                    <CategoryIcon icon={look.icon} size={36} />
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
          <SectionTitle action={recent.length > 0 && <button onClick={() => switchTab('/transactions')} className="text-sm font-medium text-accent">See all</button>}>
            Recent
          </SectionTitle>
          <Card className="overflow-hidden">
            {recent.length === 0 ? (
              <EmptyState
                icon="🧾"
                title="No transactions this month"
                text="Log your first expense or income to get started."
                action={<button className={btnPrimary} onClick={() => navigate('/add')}>Add transaction</button>}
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

type HomeView = 'left' | 'income' | 'free' | 'spent'

const VIEWS: [HomeView, string][] = [
  ['left', 'Budget'],
  ['income', 'Funds'],
  ['spent', 'Spent'],
  ['free', 'Guilt-free'],
]
