import { ask } from '../lib/ask'
import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronDown, ChevronRight, Plus, X } from 'lucide-react'
import { db, newUid, removeRecord, type Account, type Transaction, type Trip, type TripTopUp } from '../lib/db'
import { addDays, today } from '../lib/dates'
import { postable } from '../lib/funds'
import { useAccounts, useBalances } from '../lib/hooks'
import { centsToInput, currencySymbol, formatMoney, parseAmount } from '../lib/money'
import { useLoans } from '../lib/payBack'
import { useRemembered } from '../lib/remember'
import { navigate } from '../lib/router'
import { useCurrency } from '../lib/settings'
import { whenSynced } from '../lib/sync'
import { convertTopUps, isPast, needsConverting, outsideToRemove, ownsStart, removeTrip, saveOutside, saveTrip, startAmount, tripAccount, tripDates, tripState, tripsIn, useTripTransactions, useTrips, type TripState } from '../lib/trips'
import { Amounts, budgetRows, type Row } from './Amounts'
import { DatePicker } from './DatePicker'
import { FieldRow, Picker, accountGroups } from './Picker'
import { Card, ProgressBar, SectionTitle, Sheet, Switch, btnDanger, btnPrimary, inputCls } from './ui'

/**
 * How a trip is doing, as one figure: the money in its fund that's free to spend, and what's been spent of the budget below it.
 * Trips that are over, or without a fund, have no such money, so they show the budget left. `full` adds what's still to put in; `bar` shows the progress bar.
 */
export function TripSummary({ trip, state: { spent, left, saving: s }, fmt, full, bar = true }: { trip: Trip; state: TripState; fmt: (c: number) => string; full?: boolean; bar?: boolean }) {
  const progress = bar && <span className="mb-1.5 block"><ProgressBar value={spent} max={trip.budget} /></span>
  if (!s) return <>{progress}<Amounts rows={budgetRows(left, spent, trip.budget, fmt)} /></>
  const [over, spentRow] = budgetRows(left, spent, trip.budget, fmt)
  const rows: Row[] = [spentRow]
  if (left < 0) rows.push(over)
  if (full && s.short > 0) rows.push(s.months > 0 ? { label: 'Put in each month', value: fmt(s.perMonth) } : { label: 'Still to add', value: fmt(s.short) })
  return (
    <>
      <span className="mb-1.5 block">
        <span className="block text-xs text-slate-500 dark:text-slate-400">Free to spend</span>
        <span className={`block text-2xl font-bold tabular-nums ${s.free < 0 ? 'text-rose-600 dark:text-rose-400' : ''}`}>{s.free < 0 ? '-' : ''}{fmt(Math.abs(s.free))}</span>
        {s.owes > 0 && <span className="block text-xs text-slate-500 dark:text-slate-400">{s.inFund < 0 ? '-' : ''}{fmt(Math.abs(s.inFund))} in fund · {fmt(s.owes)} to pay back</span>}
      </span>
      {progress}
      <Amounts rows={rows} />
    </>
  )
}

/** Everything a trip's figures need, live. */
export function useTripData() {
  const trips = useTrips()
  const txs = useTripTransactions()
  const bal = useBalances()
  const loans = useLoans()
  const convert = !!trips && !!bal && needsConverting(trips, bal.accounts)
  useEffect(() => {
    if (convert) whenSynced().then(convertTopUps).catch(console.error)
  }, [convert])
  return trips && txs && bal && loans ? { trips, txs, money: { accounts: bal.accounts, balances: bal.balances, loans, trips } } : undefined
}

/** Home's way in to the trips you're on today. Nothing when there are none. */
export function ActiveTrips() {
  const currency = useCurrency()
  const data = useTripData()
  const active = data?.trips.filter((t) => t.start <= today() && !isPast(t)) ?? []
  if (!data || active.length === 0) return null
  const fmt = (c: number) => `${c < 0 ? '-' : ''}${formatMoney(Math.abs(c), currency)}`
  return (
    <div>
      <SectionTitle>{active.length === 1 ? 'Active trip' : 'Active trips'}</SectionTitle>
      <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
        {active.map((t) => {
          const { spent, left, saving } = tripState(t, data.txs, data.money)
          const amount = saving ? saving.free : left
          return (
            <button key={t.id} onClick={() => navigate(`/trips/${t.id}`)} className="block w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
              <span className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{t.name}</span>
                  <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{tripDates(t)}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className={`block font-semibold tabular-nums ${amount < 0 ? 'text-rose-600 dark:text-rose-400' : ''}`}>{fmt(amount)}</span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">{saving ? 'Free to spend' : 'Budget left'}</span>
                </span>
                <ChevronRight size={16} className="-mr-1 shrink-0 text-slate-400" />
              </span>
              <span className="mt-2 block"><ProgressBar value={spent} max={t.budget} /></span>
            </button>
          )
        })}
      </Card>
    </div>
  )
}

/** Budgets' Trips section: trips now or coming up, past ones folded away, and Add trip. */
export function TripsSection({ month }: { month: string }) {
  const currency = useCurrency()
  const data = useTripData()
  const [adding, setAdding] = useState(false)
  const [openPast, setOpenPast] = useRemembered('open.trips.past', false)
  if (!data) return null
  const fmt = (c: number) => formatMoney(c, currency)
  const { shown: current, past: ended } = tripsIn(data.trips, month)
  const past = ended.reverse()
  const row = (t: Trip, over: boolean) => {
    const s = tripState(t, data.txs, data.money)
    return (
      <Card key={t.id} className="overflow-hidden">
      <button onClick={() => navigate(`/trips/${t.id}${over ? '/past' : ''}`)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate font-medium">{t.name}</span>
            <ChevronRight size={16} className="shrink-0 text-slate-400" />
          </span>
          <span className="block text-xs text-slate-500 dark:text-slate-400">{tripDates(t)}</span>
          <span className="block h-1.5" />
          <TripSummary trip={t} state={s} fmt={fmt} bar={!over} />
        </span>
      </button>
      </Card>
    )
  }
  return (
    <div>
      <SectionTitle>Trips</SectionTitle>
      <div className="space-y-3">
        {current.map((t) => row(t, false))}
        {past.length > 0 && (
          <Card className="overflow-hidden">
            <button onClick={() => setOpenPast((o) => !o)} aria-expanded={openPast} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium">
              <span className="flex-1">Past trips <span className="font-normal text-slate-500 dark:text-slate-400">· {past.length}</span></span>
              <ChevronDown size={18} className={`-mr-1 shrink-0 text-slate-400 transition-transform ${openPast ? 'rotate-180' : ''}`} />
            </button>
          </Card>
        )}
        {openPast && past.map((t) => row(t, true))}
        <Card className="overflow-hidden">
          <button onClick={() => setAdding(true)} className="flex w-full items-center justify-center gap-1.5 px-4 py-3 text-sm font-semibold text-accent">
            <Plus size={16} /> Add trip
          </button>
        </Card>
      </div>
      {/* A trip in another month wouldn't show here, so it opens instead. */}
      <TripSheet open={adding} onClose={() => setAdding(false)} onAdded={(t) => tripsIn([t], month).shown.length === 0 && navigate(`/trips/${t.id}`)} />
    </div>
  )
}

/** The popup to plan a trip, or change one. */
export function TripSheet({ open, trip, onClose, onAdded, onRemoved }: { open: boolean; trip?: Trip; onClose: () => void; onAdded?: (trip: Trip) => void; onRemoved?: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={trip ? 'Edit trip' : 'Add trip'}>
      {open && <TripForm trip={trip} onClose={onClose} onAdded={onAdded} onRemoved={onRemoved} />}
    </Sheet>
  )
}

const SUGGESTED = ['Hotel', 'Food', 'Transport', 'Activities']

function TripForm({ trip, onClose, onAdded, onRemoved }: { trip?: Trip; onClose: () => void; onAdded?: (trip: Trip) => void; onRemoved?: () => void }) {
  const currency = useCurrency()
  const accounts = useAccounts()
  const trips = useTrips()
  const own = useLiveQuery(async () => (trip ? db.transactions.filter((t) => t.tripId === trip.id).toArray() : []), [trip?.id]) ?? []
  const used = own.filter((t) => t.type === 'expense').length
  const [name, setName] = useState(trip?.name ?? '')
  const [start, setStart] = useState(trip?.start ?? today())
  const [end, setEnd] = useState(trip?.end ?? today())
  const [budget, setBudget] = useState(trip ? centsToInput(trip.budget) : '')
  const [parts, setParts] = useState((trip?.parts ?? []).map((p) => ({ key: p.key, name: p.name, amount: centsToInput(p.amount) })))
  const [fundId, setFundId] = useState<number>()
  const [startText, setStartText] = useState<string>()
  const [error, setError] = useState('')

  // Every trip uses the same account; it's only asked for when there's none yet.
  const known = accounts && trips ? (accounts.find((a) => a.id === trip?.fundId) ?? tripAccount(trips, accounts)) : undefined
  const fund = known ?? accounts?.find((a) => a.id === fundId)
  const startedWith = trip && fund ? startAmount(trip, fund) : 0
  const startShown = startText ?? (startedWith ? centsToInput(startedWith) : '')
  const startCents = startText?.trim() ? parseAmount(startText) : 0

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
    if (startText !== undefined && (startCents === null || startCents === undefined || startCents < 0)) return setError('Enter a start amount, or leave it blank.')
    if (startText !== undefined && startCents && !fund) return setError('Choose the account trips are paid from.')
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
      fundId: fund?.id,
    }
    const id = await saveTrip(data, trip?.id, startText !== undefined && startCents !== startedWith ? (startCents ?? 0) : undefined)
    onClose()
    if (!trip) onAdded?.({ ...data, id })
  }
  const remove = async () => {
    if (!trip) return
    const kept = used ? `Its ${used} ${used === 1 ? 'expense stays and counts' : 'expenses stay and count'} in your monthly budgets again. ` : ''
    const back = outsideToRemove(trip, fund, own).reduce((s, u) => s + u.amount, 0)
    const out = back ? `${formatMoney(back, currency)} you put in for it leaves ${fund!.name}. ` : ''
    if (!(await ask({ title: `Delete "${trip.name}"?`, text: `${kept}${out}This cannot be undone.`, yes: 'Delete' }))) return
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
      {accounts && trips && !known && (
        <FieldRow label="Trip account">
          <Picker
            title="Trip account"
            value={fundId === undefined ? '' : String(fundId)}
            onChange={(v) => { setFundId(v ? Number(v) : undefined); setError('') }}
            groups={[{ options: [{ value: '', label: 'None' }] }, ...accountGroups(accounts, { allowed: new Set(postable(accounts).filter((a) => !a.card).map((a) => a.id)) })]}
          />
        </FieldRow>
      )}
      <div>
        <FieldRow label="Start amount">{money(startShown, (v) => { setStartText(v); setError('') }, 'Start amount')}</FieldRow>
        {fund && (
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {trip && ownsStart(trip, fund) ? `The same as ${fund.name}'s start balance in Accounts.` : `Optional. New money that goes in ${fund.name}. For money from another account, use Top up fund instead.`}
          </p>
        )}
      </div>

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

/** The Amount row of a trip's popups. */
export function AmountField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const currency = useCurrency()
  return (
    <FieldRow label="Amount">
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-slate-500">{currencySymbol(currency)}</span>
        <input inputMode="decimal" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder="0.00" className={`${inputCls} pl-8 tabular-nums`} />
      </div>
    </FieldRow>
  )
}

const OUTSIDE = 'outside'

/** The popup to put money in a trip's fund. The trip's budget stays as it is. */
export function TopUpSheet({ open, trip, topUp, transfer, short = 0, free, onClose, onChooseFund }: { open: boolean; trip: Trip; /** Money from outside the app, to change. */ topUp?: TripTopUp; /** Or a transfer from one of your accounts, to change. */ transfer?: Transaction; short?: number; /** What the trip has in the fund to spend. */ free?: number; onClose: () => void; onChooseFund: () => void }) {
  const bal = useBalances()
  const fund = bal?.accounts.find((a) => a.id === trip.fundId)
  return (
    <Sheet open={open} onClose={onClose} title={topUp || transfer ? 'Edit top-up' : 'Top up fund'}>
      {open && bal && fund && <TopUpForm trip={trip} topUp={topUp} transfer={transfer} fund={fund} bal={bal} short={short} free={free ?? 0} onClose={onClose} />}
      {open && bal && !fund && (
        <div className="space-y-4">
          <p className="text-sm text-slate-500 dark:text-slate-400">This trip has no account yet. Choose its <b>Trip account</b> first, so the money has somewhere to go.</p>
          <button type="button" onClick={onChooseFund} className={`${btnPrimary} w-full`}>Choose an account</button>
        </div>
      )}
    </Sheet>
  )
}

function TopUpForm({ trip, topUp, transfer, fund, bal, short, free, onClose }: { trip: Trip; topUp?: TripTopUp; transfer?: Transaction; fund: Account; bal: { accounts: Account[]; balances: Map<number, number> }; short: number; free: number; onClose: () => void }) {
  const currency = useCurrency()
  const old = topUp ?? transfer
  const [amount, setAmount] = useState(old ? centsToInput(old.amount) : '')
  const [fromId, setFromId] = useState(topUp ? OUTSIDE : transfer ? String(transfer.accountId) : '')
  const [date, setDate] = useState(old?.date ?? today())
  const [note, setNote] = useState(old?.note ?? '')
  /** From one of your accounts: whether the fund is to pay it back. */
  const [lent, setLent] = useState(transfer ? transfer.owedBy !== undefined : true)
  const [error, setError] = useState('')
  // From any account or fund but a card, or the trip's own fund.
  const sources = postable(bal.accounts, [transfer?.accountId]).filter((a) => (!a.card || a.id === transfer?.accountId) && a.id !== fund.id)
  const from = sources.find((a) => String(a.id) === fromId)
  const outside = fromId === OUTSIDE
  const cents = parseAmount(amount) ?? 0
  /** What the top-up being changed already put in the fund. */
  const before = topUp?.amount ?? (transfer && transfer.date <= today() ? transfer.amount : 0)
  const now = outside || date <= today() ? cents : 0
  const signed = (n: number) => (n < 0 ? `-${formatMoney(-n, currency)}` : formatMoney(n, currency))
  const row = (label: string, n: number) => ({ label, value: signed(n), red: n < 0 })

  const save = async () => {
    if (cents <= 0) return setError('Enter an amount greater than zero.')
    if (!from && !outside) return setError('Choose where the money comes from.')
    if (!date) return setError('Pick a date.')
    // Changed from one kind to the other: the old one goes.
    if (outside && transfer) await removeRecord('transactions', transfer.id)
    if (!outside && topUp) await saveOutside(trip.id, fund.uid!, undefined, topUp.key)
    if (outside) await saveOutside(trip.id, fund.uid!, { key: topUp?.key ?? newUid(), date, amount: cents, ...(note.trim() ? { note: note.trim() } : {}) }, topUp?.key)
    else {
      const data = { amount: cents, accountId: from!.id, date, note: note.trim() || 'Trip top-up', owedBy: lent ? fund.id : undefined, tripId: trip.id }
      if (transfer) await db.transactions.update(transfer.id, data)
      else await db.transactions.add({ ...data, type: 'transfer', categoryId: 0, toAccountId: fund.id, createdAt: Date.now() } as Transaction)
    }
    onClose()
  }
  const remove = async () => {
    if (!old || !(await ask({ title: `Delete this ${formatMoney(old.amount, currency)} top-up?`, text: `${fund.name} goes down by that much.`, yes: 'Delete' }))) return
    if (topUp) await saveOutside(trip.id, fund.uid!, undefined, topUp.key)
    else await removeRecord('transactions', transfer!.id)
    onClose()
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className="space-y-3">
      <FieldRow label="From">
        <Picker
          title="From"
          value={fromId}
          onChange={(v) => { setFromId(v); setError('') }}
          groups={[{ options: [{ value: OUTSIDE, label: 'External fund', icon: '💵', note: 'e.g. cash someone gave you' }] }, ...accountGroups(bal.accounts, { allowed: new Set(sources.map((a) => a.id)), extra: (a) => ({ end: formatMoney(bal.balances.get(a.id) ?? 0, currency) }) })]}
        />
      </FieldRow>
      <FieldRow label="Date"><DatePicker value={date} onChange={setDate} /></FieldRow>
      <FieldRow label="Note"><input aria-label="Top-up note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={outside ? 'e.g. From Vicky' : 'Optional'} maxLength={40} className={inputCls} /></FieldRow>
      <AmountField label="Top-up amount" value={amount} onChange={(v) => { setAmount(v); setError('') }} />
      {!old && short > 0 && cents !== short && (
        <p className="text-right text-sm">
          <button type="button" onClick={() => { setAmount(centsToInput(short)); setError('') }} className="font-semibold tabular-nums text-accent">Use {formatMoney(short, currency)} still to add</button>
        </p>
      )}
      {from && (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">Pay back {from.name}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{lent ? 'Added to To pay back on Home.' : 'Not added to To pay back.'}</p>
          </div>
          <Switch on={lent} onChange={setLent} label={`Pay back ${from.name}`} />
        </div>
      )}
      <Amounts rows={[row('Free to spend now', free), row('Free to spend after', free - before + now), ...(from ? [row(`${from.name} after`, (bal.balances.get(from.id) ?? 0) + (transfer?.accountId === from.id ? before : 0) - now)] : [])]} />
      <p className="text-xs text-slate-500 dark:text-slate-400">
        {outside ? `Money that isn't in any account in the app. It goes in ${fund.name} and doesn't count as income.` : `A transfer to ${fund.name}. The trip's budget stays at ${formatMoney(trip.budget, currency)}.`}
      </p>
      {error && <p role="alert" className="text-sm font-medium text-rose-600 dark:text-rose-400">{error}</p>}
      <div className="flex gap-2">
        {old && <button type="button" onClick={remove} className={btnDanger}>Delete</button>}
        <button type="submit" className={`${btnPrimary} flex-1`}>{old ? 'Save top-up' : 'Top up fund'}</button>
      </div>
    </form>
  )
}
