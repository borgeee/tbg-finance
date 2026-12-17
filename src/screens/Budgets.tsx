import { inPickingOrder, withFullNames } from '../lib/categories'
import { useState } from 'react'
import { Card, CategoryIcon, Header, MonthPicker, ProgressBar, SectionTitle, Sheet, btnDanger, btnPrimary, btnSecondary, inputCls } from '../components/ui'
import { db, type Category } from '../lib/db'
import { spendByCategory, useBalances, useCategories, useMonthTransactions } from '../lib/hooks'
import { centsToInput, currencySymbol, formatMoney, parseAmount } from '../lib/money'
import { useCurrency } from '../lib/settings'
import { SortableList } from '../components/SortableList'
import { reorderCategories } from '../lib/reorder'
import { budgetLines, type BudgetLine } from '../lib/funds'
import { today } from '../lib/dates'
import { navigate } from '../lib/router'

export default function Budgets({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const currency = useCurrency()
  const txs = useMonthTransactions(month)
  const categories = useCategories()
  // Fund balances as of the end of this month (or today, for the current month).
  const monthEnd = `${month}-31`
  const bal = useBalances(monthEnd < today() ? monthEnd : today())
  const [editing, setEditing] = useState<{ c: Category; line?: BudgetLine } | null>(null)
  if (!txs || !categories || !bal) return <Header title="Budgets" />

  const spentBy = spendByCategory(txs)
  const expenseCats = inPickingOrder(categories).filter((c) => c.kind === 'expense' && !c.archived)
  const lines = budgetLines(withFullNames(categories), spentBy, bal.accounts, bal.balances)
  const lineOf = new Map(lines.map((l) => [l.c.id, l]))
  const budgeted = lines.map((l) => l.c)
  const unbudgeted = expenseCats.filter((c) => !lineOf.has(c.id))
  const total = lines.reduce((s, l) => s + l.budget, 0)
  const totalSpent = lines.reduce((s, l) => s + l.spent, 0)
  const fmt = (c: number) => formatMoney(c, currency)

  return (
    <>
      <Header title="Budgets" />
      <div className="space-y-5 px-4">
        <MonthPicker month={month} onChange={setMonth} />
        <p className="px-1 text-sm text-slate-500 dark:text-slate-400">
          Budgets repeat every month. A category paid from a fund rolls over: what's in the fund is what's left. Tap a category to change it, or drag the handle on the left to rearrange.
        </p>

        {budgeted.length > 0 && (
          <Card className="p-4">
            <div className="mb-2 flex items-baseline justify-between">
              <span className="font-semibold">Total</span>
              <span className="text-sm tabular-nums text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-900 dark:text-slate-100">{fmt(totalSpent)}</span> / {fmt(total)}
              </span>
            </div>
            <ProgressBar value={totalSpent} max={total} />
          </Card>
        )}

        {budgeted.length > 0 && (
          <div>
            <SectionTitle>Monthly budgets</SectionTitle>
            <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
              <SortableList items={budgeted} onReorder={reorderCategories} label={(c) => c.name}>
              {(c) => {
                const line = lineOf.get(c.id)!
                const { spent: s, budget, left: rem, fund } = line
                return (
                  <button onClick={() => setEditing({ c, line })} className="flex w-full items-center gap-3 py-3 pl-1 pr-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <CategoryIcon icon={c.icon} color={c.color} />
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between gap-2">
                        <span className="truncate font-medium">{c.name}</span>
                        <span className="shrink-0 text-sm tabular-nums text-slate-500 dark:text-slate-400">
                          {fund ? `${fmt(s)} spent` : `${fmt(s)} / ${fmt(budget)}`}
                        </span>
                      </div>
                      <div className="my-1.5">
                        <ProgressBar value={s} max={budget} />
                      </div>
                      <p className={`text-xs ${rem < 0 ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}`}>
                        {fund
                          ? rem < 0
                            ? `${fund.icon} ${fund.name} is ${fmt(-rem)} short`
                            : `${fmt(rem)} left in ${fund.icon} ${fund.name}`
                          : rem < 0
                            ? `${fmt(-rem)} over budget`
                            : `${fmt(rem)} left`}
                      </p>
                    </div>
                  </button>
                )
              }}
              </SortableList>
            </Card>
          </div>
        )}

        {unbudgeted.length > 0 && (
          <div>
            <SectionTitle>{budgeted.length ? 'No budget set' : 'Pick categories to budget'}</SectionTitle>
            <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
              {unbudgeted.map((c) => {
                const s = spentBy.get(c.id) ?? 0
                return (
                  <button key={c.id} onClick={() => setEditing({ c })} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <CategoryIcon icon={c.icon} color={c.color} size={36} />
                    <span className="flex-1 truncate font-medium">{c.name}</span>
                    {s > 0 && <span className="text-sm tabular-nums text-slate-500 dark:text-slate-400">{fmt(s)} spent</span>}
                    <span className="text-sm font-semibold text-accent">Set</span>
                  </button>
                )
              })}
            </Card>
          </div>
        )}
      </div>

      <BudgetSheet editing={editing} currency={currency} onClose={() => setEditing(null)} />
    </>
  )
}

function BudgetSheet({ editing, currency, onClose }: { editing: { c: Category; line?: BudgetLine } | null; currency: string; onClose: () => void }) {
  const c = editing?.c
  const fund = editing?.line?.fund
  return (
    <Sheet open={!!c} onClose={onClose} title={c ? `${c.icon} ${c.name}` : ''}>
      {c && fund ? (
        <div className="space-y-4 text-sm">
          <p>
            Paid from {fund.icon} <b>{fund.name}</b>, which has <b className="tabular-nums">{formatMoney(editing!.line!.left, currency)}</b>.
          </p>
          <p className="text-slate-500 dark:text-slate-400">
            What's in the fund is what's left to spend, and anything you don't spend stays for next month. To top it up, add a <b>Transfer</b> into {fund.name}.
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => navigate('/settings/accounts')} className={`${btnSecondary} flex-1`}>Change fund</button>
            <button type="button" onClick={() => navigate(`/accounts/${fund.id}`)} className={`${btnPrimary} flex-1`}>Open {fund.name}</button>
          </div>
        </div>
      ) : (
        c && <BudgetForm key={c.id} category={c} currency={currency} onClose={onClose} />
      )}
    </Sheet>
  )
}

function BudgetForm({ category, currency, onClose }: { category: Category; currency: string; onClose: () => void }) {
  const [value, setValue] = useState(category.budget ? centsToInput(category.budget) : '')
  const [error, setError] = useState('')
  const save = async () => {
    const cents = parseAmount(value)
    if (!cents || cents <= 0) return setError('Enter an amount greater than zero.')
    await db.categories.update(category.id, { budget: cents })
    onClose()
  }
  const remove = async () => {
    await db.categories.update(category.id, { budget: undefined })
    onClose()
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className="space-y-4">
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Monthly limit</span>
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-slate-500">{currencySymbol(currency)}</span>
          <input autoFocus inputMode="decimal" value={value} onChange={(e) => { setValue(e.target.value); setError('') }} placeholder="0.00" className={`${inputCls} pl-10 text-lg tabular-nums`} />
        </div>
        {error && <span className="mt-1 block text-sm text-rose-600">{error}</span>}
      </label>
      <div className="flex gap-2">
        {category.budget ? <button type="button" onClick={remove} className={btnDanger}>Remove</button> : null}
        <button type="submit" className={`${btnPrimary} flex-1`}>Save budget</button>
      </div>
    </form>
  )
}
