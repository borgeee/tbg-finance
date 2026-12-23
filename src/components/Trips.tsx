import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronDown, ChevronRight, Plus, X } from 'lucide-react'
import { db, newUid, removeRecord, type Transaction, type Trip, type TripTopUp } from '../lib/db'
import { addDays, today } from '../lib/dates'
import { postable } from '../lib/funds'
import { useAccounts, useBalances } from '../lib/hooks'
import { centsToInput, currencySymbol, formatMoney, parseAmount } from '../lib/money'
import { useLoans } from '../lib/payBack'
import { useRemembered } from '../lib/remember'
import { navigate } from '../lib/router'
import { useCurrency } from '../lib/settings'
import { TRIP_ICONS, isPast, looseTopUps, removeTrip, tripDates, tripIcon, tripState, useTripTransactions, useTrips, type TripState } from '../lib/trips'
import { Amounts, budgetRows, type Row } from './Amounts'
import { DatePicker } from './DatePicker'
import { FieldRow, Picker, accountGroups } from './Picker'
import { Card, CategoryIcon, ProgressBar, SectionTitle, Sheet, btnDanger, btnPrimary, inputCls } from './ui'

/** A trip's budget left and spent, and how saving up for it is going. */
export function tripRows({ budget, spent, left, saving: s }: TripState, fmt: (c: number) => string): Row[] {
  const rows = budgetRows(left, spent, budget, fmt)
  if (!s) return rows
  rows.push({ label: 'In fund', value: s.inFund < 0 ? `-${fmt(-s.inFund)}` : fmt(s.inFund), red: s.inFund < 0 })
  if (s.short > 0) rows.push(s.months > 0 ? { label: 'Put in each month', value: fmt(s.perMonth) } : { label: 'Still to add to fund', value: fmt(s.short) })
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
        <CategoryIcon icon={tripIcon(t)} size={36} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate font-medium">{t.name}</span>
            <ChevronRight size={16} className="shrink-0 text-slate-400" />
          </span>
          <span className="block text-xs text-slate-500 dark:text-slate-400">{tripDates(t)}</span>
          <span className="my-1.5 block"><ProgressBar value={s.spent} max={s.budget} /></span>
          <Amounts rows={tripRows(s, fmt)} />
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
  const [icon, setIcon] = useState(trip ? tripIcon(trip) : TRIP_ICONS[0])
  const ownIcon = TRIP_ICONS.includes(icon) ? '' : icon
  const [start, setStart] = useState(trip?.start ?? today())
  const [end, setEnd] = useState(trip?.end ?? today())
  const [budget, setBudget] = useState(trip ? centsToInput(trip.budget) : '')
  const [parts, setParts] = useState((trip?.parts ?? []).map((p) => ({ key: p.key, name: p.name, amount: centsToInput(p.amount) })))
  const [fundId, setFundId] = useState(trip?.fundId)
  const [error, setError] = useState('')

  const planned = parts.reduce((s, p) => s + (parseAmount(p.amount) ?? 0), 0)
  const cents = parseAmount(budget) ?? 0
  /** What the parts can share: top-ups for the whole trip count too. */
  const loose = looseTopUps(trip?.topUps, parts)
  const toSplit = cents + loose
  const budgetLabel = trip?.topUps?.length ? 'Initial budget' : 'Total budget'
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
    if (planned > toSplit) return setError(`The parts add up to ${formatMoney(planned, currency)}, more than the budget.`)
    const data = {
      name: name.trim(),
      icon: icon.trim() || undefined,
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
      <div role="group" aria-label="Icon" className="grid grid-cols-7 gap-1.5">
        {TRIP_ICONS.map((e) => (
          <button type="button" key={e} aria-label={`Icon ${e}`} aria-pressed={e === icon} onClick={() => setIcon(e)} className={`h-11 rounded-xl text-xl transition active:scale-95 ${e === icon ? 'glass-tile-on ring-2 ring-accent' : 'glass-tile'}`}>{e}</button>
        ))}
        {/* Any other emoji, from the phone's keyboard. */}
        <input aria-label="Your own icon (emoji)" value={ownIcon} onChange={(e) => setIcon(e.target.value)} placeholder="+" maxLength={8} className={`glass-tile h-11 w-full min-w-0 rounded-xl text-center text-xl outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-accent ${ownIcon ? 'ring-2 ring-accent' : ''}`} />
      </div>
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
      <FieldRow label={budgetLabel}>{money(budget, (v) => { setBudget(v); setError('') }, budgetLabel)}</FieldRow>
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
        {planned > 0 && planned < toSplit && <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">The other {formatMoney(toSplit - planned, currency)} shows as Other.</p>}
      </div>

      {error && <p role="alert" className="text-sm font-medium text-rose-600 dark:text-rose-400">{error}</p>}
      <div className="flex gap-2 pt-1">
        {trip && <button type="button" onClick={remove} className={btnDanger}>Delete</button>}
        <button type="submit" className={`${btnPrimary} flex-1`}>{trip ? 'Save trip' : 'Add trip'}</button>
      </div>
    </form>
  )
}

/** The popup to add to a trip's budget, or change a top-up. */
export function TopUpSheet({ open, trip, topUp, onClose }: { open: boolean; trip: Trip; topUp?: TripTopUp; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={topUp ? 'Edit top-up' : 'Top up budget'}>
      {open && <TopUpForm trip={trip} topUp={topUp} onClose={onClose} />}
    </Sheet>
  )
}

function TopUpForm({ trip, topUp, onClose }: { trip: Trip; topUp?: TripTopUp; onClose: () => void }) {
  const currency = useCurrency()
  const [amount, setAmount] = useState(topUp ? centsToInput(topUp.amount) : '')
  const [date, setDate] = useState(topUp?.date ?? today())
  const [note, setNote] = useState(topUp?.note ?? '')
  const parts = trip.parts ?? []
  const [part, setPart] = useState(parts.some((p) => p.key === topUp?.part) ? topUp!.part! : '')
  const [error, setError] = useState('')
  const bal = useBalances()
  const fund = bal?.accounts.find((a) => a.id === trip.fundId)
  // Where the money can come from: any account or fund but a card, or the trip's own fund.
  const sources = bal && fund && !topUp ? postable(bal.accounts).filter((a) => !a.card && a.id !== fund.id) : []
  const [fromId, setFromId] = useState('')
  const from = sources.find((a) => String(a.id) === fromId)
  /** The transfer made with this top-up, while it's still there. */
  const moved = useLiveQuery(async () => (topUp?.transferUid ? db.transactions.where('uid').equals(topUp.transferUid).first() : undefined), [topUp?.transferUid])
  const movedFrom = moved && bal?.accounts.find((a) => a.id === moved.accountId)?.name
  const others = (trip.topUps ?? []).filter((u) => u.key !== topUp?.key)
  const before = trip.budget + others.reduce((s, u) => s + u.amount, 0)
  const cents = parseAmount(amount) ?? 0

  const fromAfter = from ? (bal!.balances.get(from.id) ?? 0) - cents : 0
  const signed = (n: number) => (n < 0 ? `-${formatMoney(-n, currency)}` : formatMoney(n, currency))

  const store = (topUps: TripTopUp[]) => db.trips.update(trip.id, { topUps: topUps.length ? topUps.sort((a, b) => a.date.localeCompare(b.date)) : undefined })
  const save = async () => {
    if (cents <= 0) return setError('Enter an amount greater than zero.')
    const transferUid = topUp ? topUp.transferUid : from ? newUid() : undefined
    await db.transaction('rw', db.trips, db.transactions, async () => {
      if (from && fund)
        await db.transactions.add({ uid: transferUid, type: 'transfer', amount: cents, categoryId: 0, accountId: from.id, toAccountId: fund.id, date, note: note.trim() || `${trip.name} top-up`, createdAt: Date.now() } as Transaction)
      // Its transfer follows a changed amount or date.
      else if (moved && topUp && (cents !== topUp.amount || date !== topUp.date)) await db.transactions.update(moved.id, { amount: cents, date })
      await store([...others, { key: topUp?.key ?? newUid(), date, amount: cents, ...(note.trim() ? { note: note.trim() } : {}), ...(part ? { part } : {}), ...(transferUid ? { transferUid } : {}) }])
    })
    onClose()
  }
  const remove = async () => {
    if (!topUp || !confirm(`Delete this ${formatMoney(topUp.amount, currency)} top-up? The trip's budget goes down by that much${moved ? `, and its transfer from ${movedFrom} is deleted too` : ''}.`)) return
    await db.transaction('rw', db.trips, db.transactions, db.deletions, async () => {
      if (moved) await removeRecord('transactions', moved.id)
      await store(others)
    })
    onClose()
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className="space-y-3">
      <FieldRow label="Amount">
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-slate-500">{currencySymbol(currency)}</span>
          <input inputMode="decimal" aria-label="Top-up amount" value={amount} onChange={(e) => { setAmount(e.target.value); setError('') }} placeholder="0.00" className={`${inputCls} pl-8 tabular-nums`} />
        </div>
      </FieldRow>
      {parts.length > 0 && (
        <FieldRow label="For">
          <Picker title="For" value={part} onChange={setPart} groups={[{ options: [{ value: '', label: 'Whole trip' }, ...parts.map((p) => ({ value: p.key, label: p.name }))] }]} />
        </FieldRow>
      )}
      {sources.length > 0 && (
        <FieldRow label="From">
          <Picker
            title="From"
            value={fromId}
            onChange={setFromId}
            groups={[{ options: [{ value: '', label: 'None' }] }, ...accountGroups(bal!.accounts, { allowed: new Set(sources.map((a) => a.id)), extra: (a) => ({ end: formatMoney(bal!.balances.get(a.id) ?? 0, currency) }) })]}
          />
        </FieldRow>
      )}
      <FieldRow label="Date"><DatePicker value={date} onChange={setDate} /></FieldRow>
      <FieldRow label="Note"><input aria-label="Top-up note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" maxLength={40} className={inputCls} /></FieldRow>
      <Amounts rows={[{ label: 'Budget now', value: formatMoney(before + (topUp?.amount ?? 0), currency) }, { label: 'Budget after', value: formatMoney(before + cents, currency) }, ...(from ? [{ label: `${from.name} after`, value: signed(fromAfter), red: fromAfter < 0 }] : [])]} />
      <p className="text-xs text-slate-500 dark:text-slate-400">
        {from && fund
          ? `Also adds a transfer from ${from.name} to ${fund.name}.`
          : moved
            ? `Changing the amount or date changes its transfer from ${movedFrom} too.`
            : fund
              ? "This raises the trip's budget only."
              : "This raises the trip's budget only. To move money with it, edit the trip and choose a fund under Save in."}
      </p>
      {error && <p role="alert" className="text-sm font-medium text-rose-600 dark:text-rose-400">{error}</p>}
      <div className="flex gap-2 pt-1">
        {topUp && <button type="button" onClick={remove} className={btnDanger}>Delete</button>}
        <button type="submit" className={`${btnPrimary} flex-1`}>{topUp ? 'Save top-up' : 'Top up'}</button>
      </div>
    </form>
  )
}
