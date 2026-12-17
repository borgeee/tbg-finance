import { useState } from 'react'
import { Card, CategoryIcon, Header, MonthPicker, ProgressBar, SectionTitle, Sheet, btnDanger, btnPrimary, inputCls } from '../components/ui'
import { db, type Category } from '../lib/db'
import { spendByCategory, useCategories, useMonthTransactions } from '../lib/hooks'
import { centsToInput, currencySymbol, formatMoney, parseAmount } from '../lib/money'
import { useCurrency } from '../lib/settings'
import { SortableList } from '../components/SortableList'
import { reorderCategories } from '../lib/reorder'

export default function Budgets({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const currency = useCurrency()
  const txs = useMonthTransactions(month)
  const categories = useCategories()
  const [editing, setEditing] = useState<Category | null>(null)
  if (!txs || !categories) return <Header title="Budgets" />

  const spentBy = spendByCategory(txs)
  const expenseCats = categories.filter((c) => c.kind === 'expense' && !c.archived)
  const budgeted = expenseCats.filter((c) => c.budget)
  const unbudgeted = expenseCats.filter((c) => !c.budget)
  const total = budgeted.reduce((s, c) => s + c.budget!, 0)
  const totalSpent = budgeted.reduce((s, c) => s + (spentBy.get(c.id) ?? 0), 0)
  const fmt = (c: number) => formatMoney(c, currency)

  return (
    <>
      <Header title="Budgets" />
      <div className="space-y-5 px-4">
        <MonthPicker month={month} onChange={setMonth} />
        <p className="px-1 text-sm text-slate-500 dark:text-slate-400">
          Budgets repeat every month. Tap a category to set or change its monthly limit, or drag the handle on the right to rearrange.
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
                const s = spentBy.get(c.id) ?? 0
                const rem = c.budget! - s
                return (
                  <button onClick={() => setEditing(c)} className="flex w-full items-center gap-3 py-3 pl-4 pr-1 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <CategoryIcon icon={c.icon} color={c.color} />
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between gap-2">
                        <span className="truncate font-medium">{c.name}</span>
                        <span className="shrink-0 text-sm tabular-nums text-slate-500 dark:text-slate-400">
                          {fmt(s)} / {fmt(c.budget!)}
                        </span>
                      </div>
                      <div className="my-1.5">
                        <ProgressBar value={s} max={c.budget!} />
                      </div>
                      <p className={`text-xs ${rem < 0 ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}`}>
                        {rem < 0 ? `${fmt(-rem)} over budget` : `${fmt(rem)} left`}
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
                  <button key={c.id} onClick={() => setEditing(c)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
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

      <BudgetSheet category={editing} currency={currency} onClose={() => setEditing(null)} />
    </>
  )
}

function BudgetSheet({ category, currency, onClose }: { category: Category | null; currency: string; onClose: () => void }) {
  return (
    <Sheet open={!!category} onClose={onClose} title={category ? `${category.icon} ${category.name}` : ''}>
      {category && <BudgetForm key={category.id} category={category} currency={currency} onClose={onClose} />}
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
