import { useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { Amounts, budgetRows } from '../components/Amounts'
import { TransactionRow } from '../components/TransactionRow'
import { TripSheet, tripRows, useTripData } from '../components/Trips'
import { Card, Header, ProgressBar, SectionTitle, btnPrimary } from '../components/ui'
import { byId, sortTransactions, useCategories } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { goBack, navigate } from '../lib/router'
import { useCurrency } from '../lib/settings'
import { TRIP_ICON, isPast, tripDates, tripState } from '../lib/trips'

/** One trip: its budget and parts, and what was spent on it. */
export default function TripScreen({ id }: { id: number }) {
  const currency = useCurrency()
  const data = useTripData()
  const categories = useCategories()
  const [editing, setEditing] = useState(false)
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
        title={`${TRIP_ICON} ${trip.name}`}
        back="/budgets"
        right={<button aria-label="Edit trip" onClick={() => setEditing(true)} className="rounded-full p-2 hover:bg-slate-200 dark:hover:bg-slate-800"><Pencil size={20} /></button>}
      />
      <div className="space-y-5 px-4">
        <Card className="p-4">
          <p className="text-sm font-medium">{tripDates(trip)}{isPast(trip) && <span className="font-normal text-slate-500 dark:text-slate-400"> · Finished</span>}</p>
          <div className="my-2"><ProgressBar value={s.spent} max={trip.budget} /></div>
          <Amounts rows={tripRows(trip, s, fmt)} />
          {s.saving && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{s.saving.short > 0 ? `Saving in ${s.saving.fund.name}.` : `${s.saving.fund.name} has enough for this trip.`}</p>}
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

        <button onClick={() => navigate(`/add/trip/${id}`)} className={`${btnPrimary} w-full`}><Plus size={18} /> Add trip expense</button>

        <div>
          <SectionTitle>Expenses</SectionTitle>
          <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
            {txs.length === 0 && <p className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">Nothing spent yet. Add bookings here too, even before the trip.</p>}
            {txs.map((t) => (
              <TransactionRow key={t.id} tx={t} category={catMap.get(t.categoryId)} currency={currency} showDate detail={[partName.get(t.tripPart ?? ''), accMap.get(t.accountId)?.name].filter(Boolean).join(' · ')} />
            ))}
          </Card>
        </div>
      </div>
      <TripSheet open={editing} trip={trip} onClose={() => setEditing(false)} onRemoved={() => goBack('/budgets')} />
    </>
  )
}
