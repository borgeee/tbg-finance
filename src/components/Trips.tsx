import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronDown, ChevronRight, Plus, X } from 'lucide-react'
import { db, newUid, type Trip } from '../lib/db'
import { addDays, today } from '../lib/dates'
import { postable } from '../lib/funds'
import { useAccounts, useBalances } from '../lib/hooks'
import { centsToInput, currencySymbol, formatMoney, parseAmount } from '../lib/money'
import { useLoans } from '../lib/payBack'
import { useRemembered } from '../lib/remember'
import { navigate } from '../lib/router'
import { useCurrency } from '../lib/settings'
import { TRIP_ICON, isPast, removeTrip, tripDates, tripState, useTripTransactions, useTrips, type TripState } from '../lib/trips'
import { Amounts, budgetRows, type Row } from './Amounts'
import { DatePicker } from './DatePicker'
import { FieldRow, Picker, accountGroups } from './Picker'
import { Card, CategoryIcon, ProgressBar, SectionTitle, Sheet, btnDanger, btnPrimary, inputCls } from './ui'

/** A trip's budget left and spent, and how saving up for it is going. */
export function tripRows(trip: Trip, { spent, left, saving: s }: TripState, fmt: (c: number) => string): Row[] {
  const rows = budgetRows(left, spent, trip.budget, fmt)
  if (!s) return rows
  rows.push({ label: 'In fund', value: s.inFund < 0 ? `-${fmt(-s.inFund)}` : fmt(s.inFund), red: s.inFund < 0 })
  if (s.short > 0) rows.push(s.months > 0 ? { label: 'Put in each month', value: fmt(s.perMonth) } : { label: 'Still to save', value: fmt(s.short) })
  return rows
}

/** Everything a trip's figures need, live. */
export function useTripData() {
  const trips = useTrips()
  const txs = useTripTransactions()
  const bal = useBalances()
  const loans = useLoans()
  return trips && txs && bal && loans ? { trips, txs, money: { accounts: bal.accounts, balances: bal.balances, loans } } : undefined
}

/** Budgets' Trips section: trips now or coming up, past ones folded away, and Add trip. */
export function TripsSection() {
  const currency = useCurrency()
  const data = useTripData()
  const [adding, setAdding] = useState(false)
  const [openPast, setOpenPast] = useRemembered('open.trips.past', false)
  if (!data) return null
  const fmt = (c: number) => formatMoney(c, currency)
  const current = data.trips.filter((t) => !isPast(t))
  const past = data.trips.filter((t) => isPast(t)).reverse()
  const row = (t: Trip) => {
    const s = tripState(t, data.txs, data.money)
    return (
      <button key={t.id} onClick={() => navigate(`/trips/${t.id}`)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
        <CategoryIcon icon={TRIP_ICON} size={36} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate font-medium">{t.name}</span>
            <ChevronRight size={16} className="shrink-0 text-slate-400" />
          </span>
          <span className="block text-xs text-slate-500 dark:text-slate-400">{tripDates(t)}</span>
          <span className="my-1.5 block"><ProgressBar value={s.spent} max={t.budget} /></span>
          <Amounts rows={tripRows(t, s, fmt)} />
        </span>
      </button>
    )
  }
  return (
    <div>
      <SectionTitle>Trips</SectionTitle>
      <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
        {current.map(row)}
        {past.length > 0 && (
          <div>
            <button onClick={() => setOpenPast((o) => !o)} aria-expanded={openPast} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium">
              <span className="flex-1">Past trips <span className="font-normal text-slate-500 dark:text-slate-400">· {past.length}</span></span>
              <ChevronDown size={18} className={`-mr-1 shrink-0 text-slate-400 transition-transform ${openPast ? 'rotate-180' : ''}`} />
            </button>
            {openPast && <div className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">{past.map(row)}</div>}
          </div>
        )}
        <button onClick={() => setAdding(true)} className="flex w-full items-center justify-center gap-1.5 px-4 py-3 text-sm font-semibold text-accent">
          <Plus size={16} /> Add trip
        </button>
      </Card>
      <TripSheet open={adding} onClose={() => setAdding(false)} />
    </div>
  )
}

/** The popup to plan a trip, or change one. */
export function TripSheet({ open, trip, onClose, onRemoved }: { open: boolean; trip?: Trip; onClose: () => void; onRemoved?: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={trip ? 'Edit trip' : 'Add trip'}>
      {open && <TripForm trip={trip} onClose={onClose} onRemoved={onRemoved} />}
    </Sheet>
  )
}

const SUGGESTED = ['Hotel', 'Food', 'Transport', 'Activities']

function TripForm({ trip, onClose, onRemoved }: { trip?: Trip; onClose: () => void; onRemoved?: () => void }) {
  const currency = useCurrency()
  const accounts = useAccounts()
  const used = useLiveQuery(async () => (trip ? db.transactions.filter((t) => t.tripId === trip.id).count() : 0), [trip?.id])
  const [name, setName] = useState(trip?.name ?? '')
  const [start, setStart] = useState(trip?.start ?? today())
  const [end, setEnd] = useState(trip?.end ?? today())
  const [budget, setBudget] = useState(trip ? centsToInput(trip.budget) : '')
  const [parts, setParts] = useState((trip?.parts ?? []).map((p) => ({ key: p.key, name: p.name, amount: centsToInput(p.amount) })))
  const [fundId, setFundId] = useState(trip?.fundId)
  const [error, setError] = useState('')

  const planned = parts.reduce((s, p) => s + (parseAmount(p.amount) ?? 0), 0)
  const cents = parseAmount(budget) ?? 0
  const change = (key: string, patch: { name?: string; amount?: string }) => {
    setParts((ps) => ps.map((p) => (p.key === key ? { ...p, ...patch } : p)))
    setError('')
  }
  const add = (n = '') => setParts((ps) => [...ps, { key: newUid(), name: n, amount: '' }])

  const save = async () => {
    if (!name.trim()) return setError('Give the trip a name.')
    if (cents <= 0) return setError('Enter a budget greater than zero.')
    // A part left completely empty is dropped.
    const kept = parts.filter((p) => p.name.trim() || p.amount.trim())
    if (kept.some((p) => !p.name.trim())) return setError('Give each part a name.')
    const bad = kept.find((p) => !((parseAmount(p.amount) ?? 0) > 0))
    if (bad) return setError(`Enter an amount for ${bad.name.trim()}.`)
    if (planned > cents) return setError(`The parts add up to ${formatMoney(planned, currency)}, more than the budget.`)
    const data = {
      name: name.trim(),
      start,
      end,
      budget: cents,
      parts: kept.length ? kept.map((p) => ({ key: p.key, name: p.name.trim(), amount: parseAmount(p.amount)! })) : undefined,
      fundId,
    }
    if (trip) await db.trips.update(trip.id, data)
    else await db.trips.add(data as Trip)
    onClose()
  }
  const remove = async () => {
    if (!trip) return
    const kept = used ? ` Its ${used} ${used === 1 ? 'expense stays and counts' : 'expenses stay and count'} in your monthly budgets again.` : ''
    if (!confirm(`Delete "${trip.name}"?${kept} This cannot be undone.`)) return
    await removeTrip(trip.id)
    onClose()
    onRemoved?.()
  }

  const money = (value: string, onChange: (v: string) => void, label: string) => (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-slate-500">{currencySymbol(currency)}</span>
      <input inputMode="decimal" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder="0.00" className={`${inputCls} pl-8 tabular-nums`} />
    </div>
  )

  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className="space-y-3">
      <FieldRow label="Name">
        <input aria-label="Trip name" value={name} onChange={(e) => { setName(e.target.value); setError('') }} placeholder="e.g. Baguio" maxLength={30} className={inputCls} />
      </FieldRow>
      <FieldRow label="First day">
        <DatePicker
          title="First day"
          value={start}
          onChange={(d) => {
            // Moving the trip keeps its length.
            const days = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000)
            setStart(d)
            setEnd(addDays(d, days))
          }}
        />
      </FieldRow>
      <FieldRow label="Last day">
        <DatePicker title="Last day" value={end} onChange={(d) => { setEnd(d); if (d < start) setStart(d) }} />
      </FieldRow>
      <FieldRow label="Total budget">{money(budget, (v) => { setBudget(v); setError('') }, 'Total budget')}</FieldRow>
      {accounts && (
        <FieldRow label="Save in">
          <Picker
            title="Save in"
            value={fundId === undefined ? '' : String(fundId)}
            onChange={(v) => setFundId(v ? Number(v) : undefined)}
            groups={[{ options: [{ value: '', label: 'None' }] }, ...accountGroups(accounts, { allowed: new Set(postable(accounts, [trip?.fundId]).filter((a) => !a.card).map((a) => a.id)) })]}
          />
        </FieldRow>
      )}

      <div className="space-y-2 pt-1">
        <p className="text-sm font-medium">Split the budget <span className="font-normal text-slate-500 dark:text-slate-400">(optional)</span></p>
        {parts.map((p) => (
          <div key={p.key} className="grid grid-cols-[1fr_8rem_auto] items-center gap-2">
            <input aria-label="Part name" value={p.name} onChange={(e) => change(p.key, { name: e.target.value })} placeholder="Name" maxLength={20} className={inputCls} />
            {money(p.amount, (v) => change(p.key, { amount: v }), `${p.name || 'Part'} budget`)}
            <button type="button" aria-label={`Remove ${p.name || 'part'}`} onClick={() => setParts((ps) => ps.filter((x) => x.key !== p.key))} className="-mr-1 rounded-full p-1.5 text-slate-400"><X size={18} /></button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          {SUGGESTED.filter((n) => !parts.some((p) => p.name.trim().toLowerCase() === n.toLowerCase())).map((n) => (
            <button type="button" key={n} onClick={() => add(n)} className="glass-tile rounded-full px-3 py-1.5 text-sm font-medium">+ {n}</button>
          ))}
          <button type="button" onClick={() => add()} className="glass-tile rounded-full px-3 py-1.5 text-sm font-medium text-accent">+ Your own</button>
        </div>
        {planned > 0 && planned < cents && <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">The other {formatMoney(cents - planned, currency)} shows as Other.</p>}
      </div>

      {error && <p role="alert" className="text-sm font-medium text-rose-600 dark:text-rose-400">{error}</p>}
      <div className="flex gap-2 pt-1">
        {trip && <button type="button" onClick={remove} className={btnDanger}>Delete</button>}
        <button type="submit" className={`${btnPrimary} flex-1`}>{trip ? 'Save trip' : 'Add trip'}</button>
      </div>
    </form>
  )
}
