import { useState } from 'react'
import { ChevronDown, Eye, EyeOff, Pencil, Plus } from 'lucide-react'
import { Amounts, budgetRows } from '../components/Amounts'
import { TransactionRow } from '../components/TransactionRow'
import { TripExpenseSheet } from '../components/TripExpense'
import { TopUpSheet, TripSheet, TripSummary, useTripData } from '../components/Trips'
import { Card, FoldTitle, Header, ProgressBar, RowIcon, SectionTitle, btnPrimary, btnSecondary, openedCls, MarkedCount } from '../components/ui'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Transaction, type TripTopUp } from '../lib/db'
import { dayLabel } from '../lib/dates'
import { byId, sortTransactions, useCategories } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { goBack } from '../lib/router'
import { useRemembered, useRememberedSet } from '../lib/remember'
import { useCurrency } from '../lib/settings'
import { unpaidLoans } from '../lib/payBack'
import { isPast, isTripsOwn, ownsStart, startAmount, tripDates, tripState } from '../lib/trips'

/** One trip: its budget and parts, and what was spent on it. View-only once it's over, or when opened from Past trips (`past`). */
export default function TripScreen({ id, past = false }: { id: number; past?: boolean }) {
  const currency = useCurrency()
  const data = useTripData()
  const categories = useCategories()
  const [editing, setEditing] = useState(false)
  const [topping, setTopping] = useState<{ topUp?: TripTopUp; transfer?: Transaction } | null>(null)
  const [spending, setSpending] = useState<{ expense?: Transaction } | null>(null)
  const [showFund, setShowFund] = useRemembered('open.trip.fund', false)
  const [showSpent, setShowSpent] = useRemembered('open.trip.expenses', false)
  const [openCats, setOpenCats] = useRememberedSet('open.trip.categories')
  const toggleCat = (cat: number) => setOpenCats((prev) => new Set(prev.has(cat) ? [...prev].filter((c) => c !== cat) : [...prev, cat]))
  /** Expenses left out of the list's totals, until the app is closed. The trip's budget and fund still count them. */
  const [hidden, setHidden] = useRememberedSet('trip.hidden')
  const toggleHidden = (tx: number) => setHidden((prev) => new Set(prev.has(tx) ? [...prev].filter((x) => x !== tx) : [...prev, tx]))
  const fundId = data?.trips.find((t) => t.id === id)?.fundId
  /** Money put in the trips' account. */
  const allAdded = useLiveQuery(async () => (fundId === undefined ? [] : sortTransactions(await db.transactions.filter((t) => (t.type === 'transfer' && t.toAccountId === fundId) || (t.type === 'income' && t.accountId === fundId)).toArray())), [fundId]) ?? []
  if (!data || !categories) return <Header title="Trip" back="/budgets" />
  const trip = data.trips.find((t) => t.id === id)
  if (!trip)
    return (
      <>
        <Header title="Not found" back="/budgets" />
        <p className="px-4 text-slate-500">This trip no longer exists.</p>
      </>
    )
  const locked = past || isPast(trip)
  const fmt = (c: number) => formatMoney(c, currency)
  const s = tripState(trip, data.txs, data.money)
  const txs = sortTransactions(data.txs.filter((t) => t.tripId === id && t.type === 'expense'))
  const catMap = byId(categories)
  /** The expenses by category, the most spent first. */
  const spentOn = [...new Set(txs.map((t) => t.categoryId))]
    .map((cat) => ({ id: cat, txs: txs.filter((t) => t.categoryId === cat) }))
    .map((g) => ({ ...g, total: g.txs.reduce((sum, t) => sum + t.amount, 0), shown: g.txs.reduce((sum, t) => (hidden.has(t.id) ? sum : sum + t.amount), 0) }))
    .sort((a, b) => b.total - a.total)
  const hiddenTotal = spentOn.reduce((sum, g) => sum + g.total - g.shown, 0)
  const accMap = byId(data.money.accounts)
  const fund = trip.fundId !== undefined ? accMap.get(trip.fundId) : undefined
  /** Not paid from the trip's account, cards included. */
  const elsewhere = new Set(fund ? txs.filter((t) => t.accountId !== fund.id).map((t) => t.id) : [])
  const NOT_TRIPS = 'not paid from the trip'
  /** Money lent to the fund that it still has to pay back. */
  const lent = new Set(unpaidLoans(data.money.loans).filter((t) => t.type === 'transfer' && t.owedBy === fund?.id).map((t) => t.id))
  const elsewhereIn = (list: Transaction[]) => list.filter((t) => elsewhere.has(t.id)).length
  const added = fund ? allAdded.filter(isTripsOwn(trip, fund, data.trips)) : []
  /** Money from outside the app, apart from the start amount. */
  const outside = (trip.topUps ?? []).filter((u) => fund && !(u.start && !ownsStart(trip, fund)) && u.fundUid === fund.uid).sort((a, b) => b.date.localeCompare(a.date))
  const startedWith = fund ? startAmount(trip, fund) : 0
  const partName = new Map((trip.parts ?? []).map((p) => [p.key, p.name]))
  return (
    <>
      <Header
        title={trip.name}
        back="/budgets"
        right={!locked && <button aria-label="Edit trip" onClick={() => setEditing(true)} className="rounded-full p-2 hover:bg-slate-200 dark:hover:bg-slate-800"><Pencil size={20} /></button>}
      />
      <div className="space-y-5 px-4">
        <Card className="p-4">
          <p className="text-sm font-medium">{tripDates(trip)}{locked && <span className="font-normal text-slate-500 dark:text-slate-400"> · {isPast(trip) ? 'Finished' : 'View only'}</span>}</p>
          <div className="h-2" />
          <TripSummary trip={trip} state={s} fmt={fmt} full bar={!locked} />
          {s.saving && !locked && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{s.saving.short > 0 ? `The budget is the plan. Add the money with Top up fund.` : `There's enough in the fund for this trip.`}{s.saving.lent > 0 && ` ${fmt(s.saving.lent)} of its top-ups is still to pay back.`}</p>}
        </Card>

        {s.parts.length > 0 && (
          <div>
            <SectionTitle>Parts</SectionTitle>
            <Card className="divide-y divide-slate-100 dark:divide-slate-800">
              {s.parts.map((p) => (
                <div key={p.part?.key ?? 'other'} className="px-4 py-3">
                  <p className="truncate text-sm font-medium">{p.name}</p>
                  {locked ? <div className="h-1.5" /> : <div className="my-1.5"><ProgressBar value={p.spent} max={p.budget || (p.spent ? p.spent / 2 : 0)} /></div>}
                  <Amounts rows={budgetRows(p.budget - p.spent, p.spent, p.budget, fmt)} />
                </div>
              ))}
            </Card>
          </div>
        )}

        {!locked && <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setTopping({})} className={`${btnSecondary} !px-2`}>Top up fund</button>
          <button onClick={() => setSpending({})} className={`${btnPrimary} !px-2`}><Plus size={18} /> Add expense</button>
        </div>}

        {fund && (added.length > 0 || outside.length > 0 || startedWith !== 0) && (
          <div>
            <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
              <FoldTitle title="Added to fund" count={added.length + outside.length + (startedWith !== 0 ? 1 : 0)} marked={added.filter((t) => lent.has(t.id)).length} why="to pay back" open={showFund} onToggle={() => setShowFund((o) => !o)} />
              {showFund && (
                <>
                  {added.map((t) => (
                    <TransactionRow key={t.id} tx={t} category={catMap.get(t.categoryId)} currency={currency} showDate forAccount={fund.id} mark={lent.has(t.id) ? 'to pay back' : undefined} viewOnly={locked} onClick={t.type === 'transfer' && !t.payback ? () => setTopping({ transfer: t }) : undefined} detail={t.type === 'transfer' ? accMap.get(t.accountId)?.name : catMap.get(t.categoryId)?.name} />
                  ))}
                  {outside.map((u) => (
                    <button key={u.key} aria-label={locked ? undefined : `Edit top-up of ${fmt(u.amount)}`} disabled={locked} onClick={() => setTopping({ topUp: u })} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <RowIcon icon="💵" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{u.note || 'Top-up'}</span>
                        <span className="block truncate text-sm text-slate-500 dark:text-slate-400">{dayLabel(u.date)}</span>
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums text-positive">+{fmt(u.amount)}</span>
                    </button>
                  ))}
                  {startedWith !== 0 && <p className="flex justify-between gap-3 px-4 py-3 text-sm"><span>Start amount</span><span className="font-medium tabular-nums">{startedWith < 0 ? '-' : ''}{fmt(Math.abs(startedWith))}</span></p>}
                </>
              )}
            </Card>
          </div>
        )}

        <div>
          <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
            <FoldTitle title="Expenses" count={txs.length} marked={elsewhereIn(txs)} why={NOT_TRIPS} end={txs.length ? fmt(s.spent - hiddenTotal) : undefined} endClass="" open={showSpent} onToggle={() => setShowSpent((o) => !o)} />
            {hiddenTotal > 0 && (
              <p className="flex justify-between gap-3 px-4 py-2 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                <span>{fmt(hiddenTotal)} hidden</span>
                <span>{fmt(s.spent)} in all</span>
              </p>
            )}
            {showSpent && (
              <>
                {txs.length === 0 && <p className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">{locked ? 'Nothing was spent.' : 'Nothing spent yet. Add bookings here too, even before the trip.'}</p>}
                {spentOn.map((g) => (
                  <div key={g.id}>
                    <button onClick={() => toggleCat(g.id)} aria-expanded={openCats.has(g.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <RowIcon icon={catMap.get(g.id)?.icon ?? '❔'} />
                      <span className="min-w-0 flex-1 truncate font-medium">{catMap.get(g.id)?.name ?? 'Uncategorised'} <span className="font-normal text-slate-500 dark:text-slate-400">· {g.txs.length}</span> <MarkedCount n={elsewhereIn(g.txs)} why={NOT_TRIPS} /></span>
                      <span className="shrink-0 font-semibold tabular-nums">{fmt(g.shown)}</span>
                      <ChevronDown size={18} className={`-mr-1 shrink-0 text-slate-400 transition-transform ${openCats.has(g.id) ? 'rotate-180' : ''}`} />
                    </button>
                    {openCats.has(g.id) && (
                      <div className={`divide-y divide-slate-100 dark:divide-slate-800 ${openedCls}`}>
                        {g.txs.map((t) => (
                          <div key={t.id} className="flex items-center">
                            <div className="min-w-0 flex-1">
                              <TransactionRow tx={t} category={catMap.get(t.categoryId)} currency={currency} showDate icon={false} mark={elsewhere.has(t.id) ? NOT_TRIPS : undefined} hidden={hidden.has(t.id)} viewOnly={locked} onClick={() => setSpending({ expense: t })} detail={[partName.get(t.tripPart ?? ''), accMap.get(t.accountId)?.name].filter(Boolean).join(' · ')} description={t.description} />
                            </div>
                            <button aria-label={`${hidden.has(t.id) ? 'Show' : 'Hide'} amount of ${t.note || 'expense'}`} aria-pressed={hidden.has(t.id)} onClick={() => toggleHidden(t.id)} className="-ml-2 mr-1 grid size-11 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-500/10">
                              {hidden.has(t.id) ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}
          </Card>
        </div>
      </div>
      <TopUpSheet open={!!topping} trip={trip} topUp={topping?.topUp} transfer={topping?.transfer} short={s.saving?.short} free={s.saving?.free} onClose={() => setTopping(null)} onChooseFund={() => { setTopping(null); setEditing(true) }} />
      <TripExpenseSheet open={!!spending} trip={trip} expense={spending?.expense} left={s.left} free={s.saving?.free} money={data.money} categories={categories} onClose={() => setSpending(null)} />
      <TripSheet open={editing} trip={trip} onClose={() => setEditing(false)} onRemoved={() => goBack('/budgets')} />
    </>
  )
}
