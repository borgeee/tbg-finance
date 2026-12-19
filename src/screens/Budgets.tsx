import { useRememberedSet } from '../lib/remember'
import { groupCategories, withFullNames } from '../lib/categories'
import { useState } from 'react'
import { CalendarPlus, ChevronDown } from 'lucide-react'
import { Card, CategoryIcon, Header, MonthPicker, ProgressBar, SectionTitle, Sheet, Switch, btnDanger, btnPrimary, btnSecondary, inputCls } from '../components/ui'
import { db, type Category } from '../lib/db'
import { spendByCategory, useBalances, useCategories, useMonthTransactions } from '../lib/hooks'
import { centsToInput, currencySymbol, formatMoney, parseAmount } from '../lib/money'
import { useCurrency } from '../lib/settings'
import { SortableList } from '../components/SortableList'
import { reorderCategories } from '../lib/reorder'
import { budgetLines, type BudgetLine } from '../lib/funds'
import { today } from '../lib/dates'
import { calendarState } from '../lib/calendar'
import { calendarLink, lastDueBefore, ordinal, REMIND_DAYS } from '../lib/due'
import { navigate } from '../lib/router'

export default function Budgets({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const currency = useCurrency()
  const txs = useMonthTransactions(month)
  const categories = useCategories()
  // Fund balances as of the end of this month (or today, for the current month).
  const monthEnd = `${month}-31`
  const bal = useBalances(monthEnd < today() ? monthEnd : today())
  const [editing, setEditing] = useState<{ c: Category; line?: BudgetLine } | null>(null)
  /** Main categories whose subcategory budgets are showing (all collapsed to start). */
  const [open, setOpen] = useRememberedSet('open.budgets')
  const toggle = (id: number) => setOpen((s) => flip(s, id))
  /** The same, for the list of categories without a budget. */
  const [openUnset, setOpenUnset] = useRememberedSet('open.budgets.unset')
  if (!txs || !categories || !bal) return <Header title="Budgets" />

  const spentBy = spendByCategory(txs)
  const allGroups = groupCategories(categories.filter((c) => c.kind === 'expense' && !c.archived))
  const lines = budgetLines(categories, spentBy, bal.accounts, bal.balances)
  const lineOf = new Map(lines.map((l) => [l.c.id, l]))
  const fullName = new Map(withFullNames(categories).map((c) => [c.id, c]))
  // Each main category with a budget of its own or on any of its subcategories, subcategories beneath.
  const groups = allGroups
    .map((g) => ({ ...g, subLines: g.subs.map((s) => lineOf.get(s.id)).filter((l): l is BudgetLine => !!l), own: lineOf.get(g.category.id) }))
    .filter((g) => g.own || g.subLines.length)
  const budgeted = groups.map((g) => g.category)
  const groupOf = new Map(groups.map((g) => [g.category.id, g]))
  const edit = (line: BudgetLine) => setEditing({ c: fullName.get(line.c.id) ?? line.c, line })
  // The same grouping for what has no budget yet. With subcategories, budgets go on those, not on the main category.
  const unbudgeted = allGroups
    .map((g) => ({ ...g, unset: (g.subs.length ? g.subs : [g.category]).filter((c) => !lineOf.has(c.id)) }))
    .filter((g) => g.unset.length > 0)
  const setBudget = (c: Category) => setEditing({ c: fullName.get(c.id) ?? c })
  const total = lines.reduce((s, l) => s + l.budget, 0)
  const totalSpent = lines.reduce((s, l) => s + l.spent, 0)
  const fmt = (c: number) => formatMoney(c, currency)

  return (
    <>
      <Header title="Budgets" />
      <div className="space-y-5 px-4">
        <MonthPicker month={month} onChange={setMonth} />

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
                const g = groupOf.get(c.id)!
                // A category without subcategories: one row, as before.
                if (g.subs.length === 0) return <LineRow line={g.own!} name={c.name} fmt={fmt} onClick={() => edit(g.own!)} />
                const all = [...(g.own ? [g.own] : []), ...g.subLines]
                const s = all.reduce((a, l) => a + l.spent, 0)
                const budget = all.reduce((a, l) => a + l.budget, 0)
                const rem = all.reduce((a, l) => a + l.left, 0)
                const isOpen = open.has(c.id)
                return (
                  <div>
                    <button onClick={() => toggle(c.id)} aria-expanded={isOpen} className="flex w-full items-center gap-3 py-3 pl-1 pr-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <CategoryIcon icon={c.icon} />
                      <div className="min-w-0 flex-1">
                        <div className="flex justify-between gap-2">
                          <span className="truncate font-medium">{c.name}</span>
                          <span className="shrink-0 text-sm tabular-nums text-slate-500 dark:text-slate-400">
                            {fmt(s)} / {fmt(budget)}
                          </span>
                        </div>
                        <div className="my-1.5">
                          <ProgressBar value={s} max={budget} />
                        </div>
                        <p className={`flex items-center justify-between gap-2 text-xs ${rem < 0 ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}`}>
                          <span>
                            {rem < 0 ? `${fmt(-rem)} over in all` : `${fmt(rem)} left in all`} · {all.length} {all.length === 1 ? 'budget' : 'budgets'}
                          </span>
                          <ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                        </p>
                      </div>
                    </button>
                    {isOpen && (
                      <div className="border-t border-slate-100 dark:border-slate-800">
                        {/* Only while the main category still has a budget or fund of its own. */}
                        {g.own && (
                          <div className="pl-10">
                            <LineRow line={g.own} name={`${c.name} (general)`} fmt={fmt} small onClick={() => edit(g.own!)} />
                          </div>
                        )}
                        {g.subLines.length > 0 && (
                          <SortableList items={g.subLines.map((l) => l.c)} onReorder={reorderCategories} label={(x) => x.name}>
                            {(x) => <LineRow line={lineOf.get(x.id)!} name={x.name} fmt={fmt} small onClick={() => edit(lineOf.get(x.id)!)} />}
                          </SortableList>
                        )}
                      </div>
                    )}
                  </div>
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
              {unbudgeted.map(({ category: c, subs, unset }) => {
                if (subs.length === 0) return <UnsetRow key={c.id} c={c} name={c.name} spent={spentBy.get(c.id) ?? 0} fmt={fmt} onClick={() => setBudget(c)} />
                const isOpen = openUnset.has(c.id)
                return (
                  <div key={c.id}>
                    <button onClick={() => setOpenUnset((s) => flip(s, c.id))} aria-expanded={isOpen} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <CategoryIcon icon={c.icon} size={36} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{c.name}</span>
                        <span className="block text-xs text-slate-500 dark:text-slate-400">{unset.length} without a budget</span>
                      </span>
                      <ChevronDown size={18} className={`-mr-1 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {isOpen && (
                      <div className="divide-y divide-slate-100 border-t border-slate-100 pl-8 dark:divide-slate-800 dark:border-slate-800">
                        {unset.map((x) => (
                          <UnsetRow key={x.id} c={x} name={x.name} spent={spentBy.get(x.id) ?? 0} fmt={fmt} small onClick={() => setBudget(x)} />
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </Card>
          </div>
        )}
      </div>

      <BudgetSheet editing={editing} saved={categories.find((c) => c.id === editing?.c.id)} currency={currency} onClose={() => setEditing(null)} />
    </>
  )
}

const flip = (s: Set<number>, id: number) => {
  const n = new Set(s)
  n.has(id) ? n.delete(id) : n.add(id)
  return n
}

/** A category without a budget yet: tap to set one. */
function UnsetRow({ c, name, spent, fmt, small, onClick }: { c: Category; name: string; spent: number; fmt: (c: number) => string; small?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`flex w-full items-center gap-3 px-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 ${small ? 'py-2.5' : 'py-3'}`}>
      <CategoryIcon icon={c.icon} size={small ? 30 : 36} />
      <span className={`min-w-0 flex-1 truncate font-medium ${small ? 'text-sm' : ''}`}>{name}</span>
      {spent > 0 && <span className="text-sm tabular-nums text-slate-500 dark:text-slate-400">{fmt(spent)} spent</span>}
      <span className="text-sm font-semibold text-accent">Set</span>
    </button>
  )
}

/** One budget: spent against its amount, or against what's in its fund. */
function LineRow({ line, name, fmt, small, onClick }: { line: BudgetLine; name: string; fmt: (c: number) => string; small?: boolean; onClick: () => void }) {
  const { c, spent: s, budget, left: rem, fund } = line
  return (
    <button onClick={onClick} className={`flex w-full items-center gap-3 pl-1 pr-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 ${small ? 'py-2.5' : 'py-3'}`}>
      <CategoryIcon icon={c.icon} size={small ? 32 : undefined} />
      <div className="min-w-0 flex-1">
        <div className="flex justify-between gap-2">
          <span className={`truncate font-medium ${small ? 'text-sm' : ''}`}>{name}</span>
          <span className="shrink-0 text-sm tabular-nums text-slate-500 dark:text-slate-400">{fund ? `${fmt(s)} spent` : `${fmt(s)} / ${fmt(budget)}`}</span>
        </div>
        <div className="my-1.5">
          <ProgressBar value={s} max={budget} />
        </div>
        <p className={`text-xs ${rem < 0 ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}`}>
          {fund
            ? rem < 0
              ? `${fund.name} is ${fmt(-rem)} short`
              : `${fmt(rem)} left in ${fund.name}`
            : rem < 0
              ? `${fmt(-rem)} over budget`
              : `${fmt(rem)} left`}
        </p>
      </div>
    </button>
  )
}

function BudgetSheet({ editing, saved, currency, onClose }: { editing: { c: Category; line?: BudgetLine } | null; saved?: Category; currency: string; onClose: () => void }) {
  const c = editing?.c
  const fund = editing?.line?.fund
  const dueDay = saved?.dueDay
  const [pickingDay, setPickingDay] = useState(false)
  const pickDay = (day?: number) => {
    setPickingDay(false)
    // Tapping the day it already has changes nothing (it would otherwise forget what's been paid).
    if (c && day !== dueDay) setDue(day)
  }
  const setDue = (day?: number) => c && db.categories.update(c.id, { dueDay: day, duePaid: day ? lastDueBefore(day) : undefined })
  return (
    <Sheet open={!!c} onClose={onClose} title={c ? `${c.icon} ${c.name}` : ''}>
      {c && editing?.line && (
        <div className="mb-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">Show on Home</span>
            <Switch label="Show on Home" on={!!saved?.onHome} onChange={(on) => db.categories.update(c.id, { onHome: on })} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">Due every month on</span>
            <button type="button" aria-haspopup="dialog" aria-label={`Due every month on: ${dueDay ? ordinal(dueDay) : 'not set'}`} onClick={() => setPickingDay(true)} className={`${inputCls} flex !w-32 items-center justify-between`}>
              <span className={dueDay ? '' : 'text-slate-500 dark:text-slate-400'}>{dueDay ? ordinal(dueDay) : 'Not set'}</span>
              <ChevronDown size={18} className="shrink-0 text-slate-400" />
            </button>
          </div>
          <Sheet open={pickingDay} onClose={() => setPickingDay(false)} title="Due every month on">
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <button
                  type="button"
                  key={d}
                  aria-label={ordinal(d)}
                  aria-pressed={d === dueDay}
                  onClick={() => pickDay(d)}
                  className={`h-11 rounded-xl font-medium tabular-nums transition active:scale-95 ${d === dueDay ? 'bg-primary text-white' : 'glass-tile'}`}
                >
                  {d}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">In shorter months, the 29th to 31st move to the last day.</p>
            {dueDay && <button type="button" onClick={() => pickDay(undefined)} className={`${btnSecondary} mt-3 w-full`}>No due date</button>}
          </Sheet>
          {dueDay && calendarState().on && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Goes to your TBG Finance calendar when you sync, with reminders 7, 3 and 1 days before and on the day. Once it's paid, this month's remaining ones stop.
            </p>
          )}
          {dueDay && !calendarState().on && (
            <div>
              <p className="mb-1.5 text-sm font-medium">Add to Google Calendar</p>
              <div className="grid grid-cols-2 gap-2">
                {REMIND_DAYS.map((n) => (
                  <a key={n} href={calendarLink(c, dueDay, n)} target="_blank" rel="noreferrer" className={`${btnSecondary} !px-2 !py-2 text-sm`}>
                    <CalendarPlus size={16} /> {n === 0 ? 'Due day' : n === 1 ? '1 day before' : `${n} days before`}
                  </a>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Tap each reminder you want, then Save in Google Calendar. It repeats every month, even when this app is closed. Or{' '}
                <button type="button" onClick={() => navigate('/settings/sync')} className="font-semibold text-accent">connect Google Calendar</button>{' '}
                to add them all at once and stop them when paid.
              </p>
            </div>
          )}
        </div>
      )}
      {c && fund ? (
        <div className="space-y-4 text-sm">
          <p>
            Paid from <b>{fund.name}</b>, which has <b className="tabular-nums">{formatMoney(editing!.line!.left, currency)}</b>.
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
