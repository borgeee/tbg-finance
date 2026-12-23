import { useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { Amounts, budgetRows } from '../components/Amounts'
import { TransactionRow } from '../components/TransactionRow'
import { TopUpSheet, TripSheet, tripRows, useTripData } from '../components/Trips'
import { Card, Header, ProgressBar, SectionTitle, btnPrimary, btnSecondary } from '../components/ui'
import { dayLabel } from '../lib/dates'
import type { TripTopUp } from '../lib/db'
import { byId, sortTransactions, useCategories } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { goBack, navigate } from '../lib/router'
import { useCurrency } from '../lib/settings'
import { isPast, tripDates, tripIcon, tripState } from '../lib/trips'

/** One trip: its budget and parts, and what was spent on it. */
export default function TripScreen({ id }: { id: number }) {
  const currency = useCurrency()
  const data = useTripData()
  const categories = useCategories()
  const [editing, setEditing] = useState(false)
  const [topping, setTopping] = useState<{ topUp?: TripTopUp } | null>(null)
  if (!data || !categories) return <Header title="Trip" back="/budgets" />
  const trip = data.trips.find((t) => t.id === id)
  if (!trip)
    return (
      <>
        <Header title="Not found" back="/budgets" />
        <p className="px-4 text-slate-500">This trip no longer exists.</p>
      </>
    )
  const fmt = (c: number) => formatMoney(c, currency)
  const s = tripState(trip, data.txs, data.money)
  const txs = sortTransactions(data.txs.filter((t) => t.tripId === id))
  const catMap = byId(categories)
  const accMap = byId(data.money.accounts)
  const partName = new Map((trip.parts ?? []).map((p) => [p.key, p.name]))
  return (
    <>
      <Header
        title={`${tripIcon(trip)} ${trip.name}`}
        back="/budgets"
        right={<button aria-label="Edit trip" onClick={() => setEditing(true)} className="rounded-full p-2 hover:bg-slate-200 dark:hover:bg-slate-800"><Pencil size={20} /></button>}
      />
      <div className="space-y-5 px-4">
        <Card className="p-4">
          <p className="text-sm font-medium">{tripDates(trip)}{isPast(trip) && <span className="font-normal text-slate-500 dark:text-slate-400"> · Finished</span>}</p>
          <div className="my-2"><ProgressBar value={s.spent} max={s.budget} /></div>
          <Amounts rows={tripRows(s, fmt)} />
          {s.saving && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{s.saving.short > 0 ? `The budget is the plan. Add the money to ${s.saving.fund.name} with a Transfer.` : `${s.saving.fund.name} has enough for this trip.`}</p>}
        </Card>

        {s.parts.length > 0 && (
          <div>
            <SectionTitle>Parts</SectionTitle>
            <Card className="divide-y divide-slate-100 dark:divide-slate-800">
              {s.parts.map((p) => (
                <div key={p.part?.key ?? 'other'} className="px-4 py-3">
                  <p className="truncate text-sm font-medium">{p.name}</p>
                  <div className="my-1.5"><ProgressBar value={p.spent} max={p.budget || (p.spent ? p.spent / 2 : 0)} /></div>
                  <Amounts rows={budgetRows(p.budget - p.spent, p.spent, p.budget, fmt)} />
                </div>
              ))}
            </Card>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setTopping({})} className={`${btnSecondary} !px-2`}>Top up budget</button>
          <button onClick={() => navigate(`/add/trip/${id}`)} className={`${btnPrimary} !px-2`}><Plus size={18} /> Add expense</button>
        </div>

        {!!trip.topUps?.length && (
          <div>
            <SectionTitle>Budget</SectionTitle>
            <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
              <p className="flex justify-between gap-3 px-4 py-3 text-sm font-medium"><span>Initial budget</span><span className="tabular-nums">{fmt(trip.budget)}</span></p>
              {trip.topUps.map((u) => (
                <button key={u.key} aria-label={`Edit top-up of ${fmt(u.amount)}`} onClick={() => setTopping({ topUp: u })} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{u.note || 'Top-up'}</span>
                    <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{[dayLabel(u.date), partName.get(u.part ?? '')].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="shrink-0 font-medium tabular-nums text-positive">+{fmt(u.amount)}</span>
                </button>
              ))}
              <p className="flex justify-between gap-3 px-4 py-3 text-sm font-semibold"><span>Total budget</span><span className="tabular-nums">{fmt(s.budget)}</span></p>
            </Card>
          </div>
        )}

        <div>
          <SectionTitle>Expenses</SectionTitle>
          <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
            {txs.length === 0 && <p className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">Nothing spent yet. Add bookings here too, even before the trip.</p>}
            {txs.map((t) => (
              <TransactionRow key={t.id} tx={t} category={catMap.get(t.categoryId)} currency={currency} showDate detail={[partName.get(t.tripPart ?? ''), accMap.get(t.accountId)?.name].filter(Boolean).join(' · ')} description={t.description} />
            ))}
          </Card>
        </div>
      </div>
      <TopUpSheet open={!!topping} trip={trip} topUp={topping?.topUp} onClose={() => setTopping(null)} />
      <TripSheet open={editing} trip={trip} onClose={() => setEditing(false)} onRemoved={() => goBack('/budgets')} />
    </>
  )
}
