import { useRemembered, useRememberedSet } from '../lib/remember'
import { groupCategories, inMonth, monthName, monthsLabel, withFullNames } from '../lib/categories'
import { useEffect, useState } from 'react'
import { CalendarPlus, ChevronDown } from 'lucide-react'
import { DayPicker, MonthsPicker } from '../components/DatePicker'
import { Picker } from '../components/Picker'
import { Card, FoldTitle, Header, MonthPicker, ProgressBar, RowIcon, SectionTitle, Sheet, Switch, btnDanger, btnPrimary, btnSecondary, inputCls, openedCls } from '../components/ui'
import { db, type Category } from '../lib/db'
import { useLiveQuery } from 'dexie-react-hooks'
import { budgetSpend, useBalances, useCategories, useMonthTransactions } from '../lib/hooks'
import { centsToInput, currencySymbol, formatMoney, parseAmount } from '../lib/money'
import { useCurrency } from '../lib/settings'
import { ReorderTitle, useReordering } from '../components/ReorderTitle'
import { SortableList } from '../components/SortableList'
import { reorderCategories } from '../lib/reorder'
import { HALF, budgetLines, forTotals, fundFor, inHalves, splitStart, type BudgetLine } from '../lib/funds'
import { monthLabel, shiftMonth, today } from '../lib/dates'
import { changeEnds, saveBudget, withBudgetsIn } from '../lib/monthBudget'
import { cardForBill } from '../lib/cards'
import { GOAL_EVERY, goalState } from '../lib/goals'
import { calendarState } from '../lib/calendar'
import { calendarLink, previousDue, REMIND_DAYS } from '../lib/due'
import { navigate } from '../lib/router'
import { Amounts, budgetRows, type Row } from '../components/Amounts'
import { TripsSection } from '../components/Trips'

export default function Budgets({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const currency = useCurrency()
  const txs = useMonthTransactions(month)
  const everyMonth = useCategories()
  /** With the budgets this month has. */
  const categories = everyMonth && withBudgetsIn(everyMonth, month)
  // Split budgets carry over what's left in their fund (or from earlier halves), so they look at every transaction.
  const allTxs = useLiveQuery(() => (everyMonth?.some((c) => c.split === 'half') ? db.transactions.toArray() : []), [everyMonth])
  // A budget split before its start was saved: it starts in the month it was split in, so leftovers carry on into next month.
  useEffect(() => {
    for (const c of everyMonth ?? []) if (c.split === 'half' && !c.splitFrom) db.categories.update(c.id, { splitFrom: splitStart(c) })
  }, [everyMonth])
  // Fund balances as of the end of this month (or today, for the current month).
  const monthEnd = `${month}-31`
  const bal = useBalances(monthEnd < today() ? monthEnd : today())
  const [editing, setEditing] = useState<{ c: Category; line?: BudgetLine } | null>(null)
  /** Main categories whose subcategory budgets are showing (all collapsed to start). */
  const [open, setOpen] = useRememberedSet('open.budgets')
  const toggle = (id: number) => setOpen((s) => flip(s, id))
  /** The same, for the list of categories without a budget. */
  const [openUnset, setOpenUnset] = useRememberedSet('open.budgets.unset')
  const [showLeft, setShowLeft] = useRemembered('open.budgets.left', false)
  const [showSkipped, setShowSkipped] = useRemembered('open.budgets.skipped', false)
  const [showUnset, setShowUnset] = useRemembered('open.budgets.nobudget', false)
  const reordering = useReordering()
  if (!txs || !categories || !bal) return <Header title="Budgets" />

  const spentBy = budgetSpend(txs)
  const allGroups = groupCategories(categories.filter((c) => c.kind === 'expense' && !c.archived))
  // Totals and main categories are for the whole month; a budget split in halves shows the half we're in.
  const monthLines = budgetLines(categories, spentBy, bal.accounts, bal.balances, month, txs)
  const lines = inHalves(monthLines, allTxs ?? [], bal.accounts, month)
  const lineOf = new Map(lines.map((l) => [l.c.id, l]))
  const fullName = new Map(withFullNames(categories).map((c) => [c.id, c]))
  // Each main category with a budget of its own or on any of its subcategories, subcategories beneath.
  const groups = allGroups
    .map((g) => ({ ...g, subLines: g.subs.map((s) => lineOf.get(s.id)).filter((l): l is BudgetLine => !!l), own: lineOf.get(g.category.id) }))
    .filter((g) => g.own || g.subLines.length)
  const budgeted = groups.map((g) => g.category)
  const groupOf = new Map(groups.map((g) => [g.category.id, g]))
  const edit = (line: BudgetLine) => setEditing({ c: fullName.get(line.c.id) ?? line.c, line })
  // Budgets (and funds) only for other months, e.g. Oct – Dec.
  const offMonth = allGroups
    .flatMap((g) => (g.subs.length ? g.subs : [g.category]))
    .filter((c) => (c.budget || fundFor(bal.accounts, c.id)) && !inMonth(c, month))
  const off = new Set(offMonth.map((c) => c.id))
  // The same grouping for what has no budget yet. With subcategories, budgets go on those, not on the main category.
  // A card's bill category (e.g. Mcc) is left out: it only holds the bill's due date, and the card's payment fund covers it.
  const cardBill = (c: Category) => !!cardForBill(bal.accounts, c.id) && !spentBy.get(c.id)
  const unbudgeted = allGroups
    .map((g) => ({ ...g, unset: (g.subs.length ? g.subs : [g.category]).filter((c) => !lineOf.has(c.id) && !off.has(c.id) && !cardBill(c)) }))
    .filter((g) => g.unset.length > 0)
  const setBudget = (c: Category) => setEditing({ c: fullName.get(c.id) ?? c })
  const totals = forTotals(monthLines, allTxs, bal.accounts, month)
  const total = totals.reduce((s, l) => s + l.budget, 0)
  const totalSpent = totals.reduce((s, l) => s + l.spent, 0)
  // Which budgets still have something left, most first, with the same amounts as their rows below.
  const withLeft = lines.filter((l) => l.left > 0).sort((a, b) => b.left - a.left)
  const fmt = (c: number) => formatMoney(c, currency)

  return (
    <>
      <Header title="Budgets" />
      <div className="space-y-5 px-4">
        <MonthPicker month={month} onChange={setMonth} />

        {budgeted.length > 0 && (
          <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
            <div className="p-4">
              <div className="mb-2 flex items-baseline justify-between">
                <span className="font-semibold">Total</span>
                <span className="text-sm tabular-nums text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{fmt(totalSpent)}</span> / {fmt(total)}
                </span>
              </div>
              <ProgressBar value={totalSpent} max={total} />
            </div>
            {withLeft.length > 0 && (
              <FoldTitle title="Budget left" count={withLeft.length} end={fmt(withLeft.reduce((s, l) => s + l.left, 0))} endClass="" open={showLeft} onToggle={() => setShowLeft((o) => !o)} />
            )}
            {showLeft && withLeft.map((l) => (
              <button key={l.c.id} onClick={() => edit(l)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <RowIcon icon={l.c.icon} small />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {l.c.name}
                  {l.period && <span className="font-normal text-slate-500 dark:text-slate-400"> · {l.period}</span>}
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums">{fmt(l.left)}</span>
              </button>
            ))}
          </Card>
        )}

        {budgeted.length > 0 && (
          <div>
            <ReorderTitle title="Monthly budgets" mode={reordering} show={lines.length > 1} />
            <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
              <SortableList items={budgeted} mode={reordering} onReorder={reorderCategories} label={(c) => c.name}>
              {(c) => {
                const g = groupOf.get(c.id)!
                // A category without subcategories: one row, as before.
                if (g.subs.length === 0) return <LineRow line={g.own!} name={c.name} fmt={fmt} onClick={() => edit(g.own!)} />
                // No combined amounts: each subcategory has its own budget and fund. Just how many, and how many are over.
                const all = [...(g.own ? [g.own] : []), ...g.subLines]
                const over = all.filter((l) => l.left < 0).length
                const isOpen = open.has(c.id)
                return (
                  <div>
                    <button onClick={() => toggle(c.id)} aria-expanded={isOpen} className="flex w-full items-center gap-3 py-3 pl-1 pr-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <RowIcon icon={c.icon} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium">{c.name}</span>
                          <ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                        </div>
                        <span className="block text-xs text-slate-500 dark:text-slate-400">
                          {all.length} {all.length === 1 ? 'budget' : 'budgets'}
                          {over > 0 && <span className="font-semibold text-rose-600 dark:text-rose-400"> · {over} over</span>}
                        </span>
                      </div>
                    </button>
                    {isOpen && (
                      <div className={`${openedCls} ${reordering.on ? '-ml-10' : '-ml-3'}`}>
                        {/* Only while the main category still has a budget or fund of its own. */}
                        {g.own && (
                          <div className={reordering.on ? 'pl-10' : 'pl-3'}>
                            <LineRow line={g.own} name={`${c.name} (general)`} fmt={fmt} small onClick={() => edit(g.own!)} />
                          </div>
                        )}
                        {g.subLines.length > 0 && (
                          <SortableList items={g.subLines.map((l) => l.c)} mode={reordering} onReorder={reorderCategories} label={(x) => x.name}>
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

        {offMonth.length > 0 && (
          <div>
            <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
              <FoldTitle title="Skipped this month" count={offMonth.length} open={showSkipped} onToggle={() => setShowSkipped((o) => !o)} />
              {showSkipped && offMonth.map((c) => (
                <button key={c.id} onClick={() => setBudget(c)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <RowIcon icon={c.icon} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{c.name}</span>
                    <span className="block text-xs tabular-nums text-slate-500 dark:text-slate-400">
                      {c.skipped?.includes(month) ? `Skipped in ${monthName(Number(month.slice(5, 7)))}` : monthsLabel(c.months)}{c.budget ? ` · ${fmt(c.budget)}` : ''}
                    </span>
                  </span>
                </button>
              ))}
            </Card>
          </div>
        )}

        {unbudgeted.length > 0 && (
          <div>
            {/* Folded away once there are budgets; before that, it's where you start. */}
            {budgeted.length === 0 && <SectionTitle>Pick categories to budget</SectionTitle>}
            <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
              {budgeted.length > 0 && (
                <FoldTitle title="No budget set" count={unbudgeted.reduce((n, g) => n + g.unset.length, 0)} open={showUnset} onToggle={() => setShowUnset((o) => !o)} />
              )}
              {(showUnset || budgeted.length === 0) && unbudgeted.map(({ category: c, subs, unset }) => {
                if (subs.length === 0) return <UnsetRow key={c.id} c={c} name={c.name} spent={spentBy.get(c.id) ?? 0} fmt={fmt} onClick={() => setBudget(c)} />
                const isOpen = openUnset.has(c.id)
                return (
                  <div key={c.id}>
                    <button onClick={() => setOpenUnset((s) => flip(s, c.id))} aria-expanded={isOpen} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <RowIcon icon={c.icon} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{c.name}</span>
                        <span className="block text-xs text-slate-500 dark:text-slate-400">{unset.length} without a budget</span>
                      </span>
                      <ChevronDown size={18} className={`-mr-1 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {isOpen && (
                      <div className={`divide-y divide-slate-100 dark:divide-slate-800 ${openedCls}`}>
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

        <TripsSection month={month} />
      </div>

      <BudgetSheet editing={editing} saved={categories.find((c) => c.id === editing?.c.id)} month={month} currency={currency} onClose={() => setEditing(null)} />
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
    <button onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
      <RowIcon icon={c.icon} small={small} />
      <span className={`min-w-0 flex-1 truncate font-medium ${small ? 'text-sm' : ''}`}>{name}</span>
      {spent > 0 && <span className="text-sm tabular-nums text-slate-500 dark:text-slate-400">{fmt(spent)} spent</span>}
      <span className="text-sm font-semibold text-accent">Set</span>
    </button>
  )
}

/** "Grocery fund", but "Utility & Condo fund" as it is. */
const fundName = (name: string) => (/\bfunds?$/i.test(name.trim()) ? name.trim() : `${name.trim()} fund`)

/** One budget: spent against its amount (or, for a fund without one, against what's in the fund), and what the fund holds. */
function LineRow({ line, name, fmt, small, onClick }: { line: BudgetLine; name: string; fmt: (c: number) => string; small?: boolean; onClick: () => void }) {
  const { c, spent: s, budget, left: rem, fund, fundLeft = 0, period, carry, movedOut } = line
  const signed = (n: number) => (n < 0 ? `-${fmt(-n)}` : fmt(n))
  const inFund: Row = { label: 'In fund', value: signed(fundLeft), red: fundLeft < 0 }
  // Second half: what the first half left (or took, when it went over).
  // What earlier halves left over (or went over), already counted in this half's budget.
  const carried: Row[] = carry ? [{ label: carry < 0 ? 'Over before' : 'Carried over', value: carry < 0 ? `-${fmt(-carry)}` : `+${fmt(carry)}`, red: carry < 0 }] : []
  // Transferred out of the fund to another account: used up, like spending.
  const moved: Row[] = movedOut ? [{ label: 'Moved out', value: fmt(movedOut) }] : []
  // A savings goal for the fund (what's in it counts, as In fund shows): what's due, and what to put in each month to be ready.
  const g = fund && c.goal ? goalState(c.goal, fundLeft) : undefined
  const goal: Row[] = !g
    ? []
    : g.short === 0
    ? [{ label: `Ready for ${g.dueLabel}`, value: fmt(g.amount) }]
    : [{ label: `Goal for ${g.dueLabel}`, value: fmt(g.amount) }, g.months === 0 ? { label: 'Short this month', value: fmt(g.short), red: true } : { label: 'Put in each month', value: fmt(g.perMonth) }]
  const rows: Row[] = !fund ? [...budgetRows(rem, s, budget, fmt), ...carried] : c.budget ? [...budgetRows(rem, s, budget, fmt), ...moved, ...carried, inFund, ...goal] : [inFund, { label: 'Spent', value: fmt(s) }, ...goal]
  return (
    <button onClick={onClick} className={`flex w-full items-center gap-3 pl-1 pr-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 ${small ? 'py-2.5' : 'py-3'}`}>
      <RowIcon icon={c.icon} small={small} />
      <div className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className={`min-w-0 truncate font-medium ${small ? 'text-sm' : ''}`}>{name}</span>
          {period && <span className="shrink-0 rounded-md bg-soft px-1.5 py-0.5 text-xs font-medium tabular-nums text-on-soft">{period}</span>}
        </span>
        <div className="my-1.5">
          <ProgressBar value={c.budget ? budget - rem : s} max={budget} />
        </div>
        <Amounts rows={rows} />
      </div>
    </button>
  )
}

function BudgetSheet({ editing, saved, month, currency, onClose }: { editing: { c: Category; line?: BudgetLine } | null; saved?: Category; month: string; currency: string; onClose: () => void }) {
  const c = editing?.c
  const [reminders, setReminders] = useState(false)
  const skipLabel = month === today().slice(0, 7) ? 'Skip this month' : `Skip ${monthName(Number(month.slice(5, 7)))}`
  const fund = editing?.line?.fund
  const dueDay = saved?.dueDay
  const pickDay = (day?: number) => {
    // Tapping the day it already has changes nothing (it would otherwise forget what's been paid).
    if (c && day !== dueDay) setDue(day)
  }
  const setDue = (day?: number) => c && db.categories.update(c.id, { dueDay: day, duePaid: day ? previousDue(day) : undefined })
  return (
    <Sheet open={!!c} onClose={onClose} title={c ? `${c.icon} ${c.name}` : ''}>
      {c && (
        <div className="mb-4 space-y-3">
          {editing?.line && <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">Show on Home</span>
            <Switch label="Show on Home" on={!!saved?.onHome} onChange={(on) => db.categories.update(c.id, { onHome: on })} />
          </div>}
          {saved?.budget && (!saved.months?.length || saved.months.includes(Number(month.slice(5, 7)))) ? (
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">{skipLabel}</span>
                <Switch
                  label={skipLabel}
                  on={!!saved.skipped?.includes(month)}
                  onChange={(on) => {
                    // Months more than a year back are forgotten.
                    const kept = (saved.skipped ?? []).filter((m) => m !== month && m >= `${Number(today().slice(0, 4)) - 1}${today().slice(4, 7)}`)
                    db.categories.update(c.id, { skipped: on ? [...kept, month] : kept.length ? kept : undefined })
                  }}
                />
              </div>
              {saved.skipped?.includes(month) && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">No budget or bill this month. It's back by itself next month.</p>}
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">Months</span>
            <div className="w-40 shrink-0"><MonthsPicker title="Which months?" value={saved?.months} onChange={(months) => db.categories.update(c.id, { months })} /></div>
          </div>
          {saved?.budget ? (
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">Split</span>
              <div className="w-40 shrink-0">
                <Picker
                  title="Split the budget"
                  value={saved.split ?? 'month'}
                  onChange={(v) => db.categories.update(c.id, v === 'half' ? { split: 'half', splitFrom: `${today().slice(0, 7)}-a` } : { split: undefined, splitFrom: undefined })}
                  groups={[{ options: [
                    { value: 'month', label: 'Whole month', note: `${formatMoney(saved.budget, currency)} for the month` },
                    { value: 'half', label: 'Two halves', note: `${formatMoney(Math.floor(saved.budget / 2), currency)} each, leftovers carry over` },
                  ] }]}
                />
              </div>
            </div>
          ) : null}
          {saved?.budget && saved.split === 'half' ? (
            <p className="-mt-1 text-xs text-slate-500 dark:text-slate-400">
              {fund ? `Each half carries over what's left in ${fundName(fund.name)}. A top-up on the ${HALF}th or the last day of the month counts for the half after.` : 'Each half carries over what the half before left, or takes what it went over.'}
            </p>
          ) : null}
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">Due day</span>
            <div className="w-40 shrink-0"><DayPicker title="Due day" value={dueDay} onChange={pickDay} none="No due date" /></div>
          </div>
          {dueDay && calendarState().on && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Reminders go to Google Calendar when you sync, and stop once it's paid.
            </p>
          )}
          {dueDay && !calendarState().on && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">Reminders</span>
              <div className="w-40 shrink-0">
                <button type="button" onClick={() => setReminders(true)} className={`${inputCls} flex items-center gap-2 text-left`}>
                  <span className="min-w-0 flex-1 truncate">Calendar</span>
                  <CalendarPlus size={18} className="shrink-0 text-slate-400" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {c && fund && saved && <GoalFields key={c.id} category={saved} currency={currency} />}
      {c && fund && (
        <div className="mb-4 space-y-1 text-sm">
          <p>
            Paid from <b>{fundName(fund.name)}</b>, which has <b className="tabular-nums">{formatMoney(editing!.line!.fundLeft!, currency)}</b>.{' '}
            <button type="button" onClick={() => navigate(`/accounts/${fund.id}`)} className="font-semibold text-accent">Open fund</button>
          </p>
          <p className="text-slate-500 dark:text-slate-400">What you don't spend stays in the fund. Top it up with a <b>Transfer</b>.</p>
        </div>
      )}
      <Sheet open={reminders && !!c && !!dueDay} onClose={() => setReminders(false)} title="Add to Google Calendar">
        <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">Tap one, then Save in Google Calendar. Each repeats every month it's due.</p>
        <div className="grid grid-cols-2 gap-2">
          {c && dueDay && REMIND_DAYS.map((n) => (
            <a key={n} href={calendarLink(saved ?? c, dueDay, n)} target="_blank" rel="noreferrer" className={`${btnSecondary} !px-2 !py-2 text-sm`}>
              <CalendarPlus size={16} /> {n === 0 ? 'Due day' : n === 1 ? '1 day before' : `${n} days before`}
            </a>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          Or{' '}
          <button type="button" onClick={() => navigate('/settings/sync')} className="font-semibold text-accent">connect Google Calendar</button>{' '}
          to add them all, and stop them once it's paid.
        </p>
      </Sheet>
      {c && <BudgetForm key={c.id} category={saved ?? c} month={month} currency={currency} onClose={onClose} />}
    </Sheet>
  )
}

/** A fund's savings goal: how much is due, how often, and the month it's next due. Saved as you change it. */
function GoalFields({ category, currency }: { category: Category; currency: string }) {
  const goal = category.goal
  const [value, setValue] = useState(goal ? centsToInput(goal.amount) : '')
  const month = today().slice(0, 7)
  const change = (v: string) => {
    setValue(v)
    const cents = v.trim() ? parseAmount(v) : 0
    if (cents === null) return
    if (!cents) return db.categories.update(category.id, { goal: undefined })
    if (cents !== goal?.amount) db.categories.update(category.id, { goal: { every: 12, next: shiftMonth(month, 1), ...goal, amount: cents } })
  }
  const set = (patch: Partial<NonNullable<Category['goal']>>) => goal && db.categories.update(category.id, { goal: { ...goal, ...patch } })
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(month, i))
  return (
    <div className="mb-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">Savings goal</span>
        <div className="relative w-40 shrink-0">
          <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-slate-500">{currencySymbol(currency)}</span>
          <input inputMode="decimal" aria-label="Savings goal" value={value} onChange={(e) => change(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} placeholder="None" className={`${inputCls} pl-9 tabular-nums`} />
        </div>
      </div>
      {goal && (
        <>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">Comes due</span>
            <div className="w-40 shrink-0">
              <Picker title="How often it's due" value={String(goal.every)} onChange={(v) => set({ every: Number(v) })} groups={[{ options: GOAL_EVERY.map((e) => ({ value: String(e.months), label: e.label })) }]} />
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">Next due</span>
            <div className="w-40 shrink-0">
              <Picker
                title="Next due"
                value={goalState(goal, 0).due}
                onChange={(v) => set({ next: v })}
                groups={[{ options: months.map((m) => ({ value: m, label: `${monthName(Number(m.slice(5, 7)))} ${m.slice(0, 4)}` })) }]}
              />
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">What's in the fund counts toward it. After it's due, the next one starts by itself.</p>
        </>
      )}
    </div>
  )
}

function BudgetForm({ category, month, currency, onClose }: { category: Category; month: string; currency: string; onClose: () => void }) {
  /** The last month the change is for, unless it goes on. */
  const ends = changeEnds(category, month)
  const [value, setValue] = useState(category.budget ? centsToInput(category.budget) : '')
  const [error, setError] = useState('')
  const save = async () => {
    const cents = parseAmount(value)
    if (!cents || cents <= 0) return setError('Enter an amount greater than zero.')
    await saveBudget(category.id, month, cents)
    onClose()
  }
  const remove = async () => {
    await saveBudget(category.id, month, undefined)
    onClose()
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className="space-y-4">
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Monthly budget</span>
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-slate-500">{currencySymbol(currency)}</span>
          <input inputMode="decimal" value={value} onChange={(e) => { setValue(e.target.value); setError('') }} placeholder="0.00" className={`${inputCls} pl-10 text-lg tabular-nums`} />
        </div>
        {error && <span className="mt-1 block text-sm text-rose-600">{error}</span>}
        <span className="mt-1.5 block text-xs text-slate-500 dark:text-slate-400">{ends === month ? `Only for ${monthLabel(month)}. Other months keep theirs.` : `From ${monthLabel(month)}${ends ? ` to ${monthLabel(ends)}` : ' on'}. Earlier months keep theirs.`}</span>
      </label>
      <div className="flex gap-2">
        {category.budget ? <button type="button" onClick={remove} className={btnDanger}>Remove</button> : null}
        <button type="submit" className={`${btnPrimary} flex-1`}>Save budget</button>
      </div>
    </form>
  )
}
