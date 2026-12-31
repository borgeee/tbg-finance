import { ask } from '../lib/ask'
import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ChevronDown, Repeat, Trash2 } from 'lucide-react'
import { CategoryIcon, Header, Sheet, Switch, btnPrimary, inputCls, TileFace, tileCls, tileRow } from '../components/ui'
import { db, type Category, type EntryType, type Frequency, type Transaction, removeRecord, type Trip } from '../lib/db'
import { dayLabel, today } from '../lib/dates'
import { accountDelta, useAccounts, useBalances, useCategories } from '../lib/hooks'
import { centsToInput, currencySymbol, formatMoney, parseAmount } from '../lib/money'
import { goBack, navigate } from '../lib/router'
import { useCurrency } from '../lib/settings'
import { FREQUENCY_LABEL, runRecurring } from '../lib/recurring'
import { checkBudgetAlerts, checkCardAlerts } from '../lib/alerts'
import { fundFor, postable } from '../lib/funds'
import { defaultAside, payFundOf } from '../lib/cards'
import { guiltFreeAccounts } from '../lib/guiltFree'
import { allOwed, useLoans } from '../lib/payBack'
import { useKeyboardHeight } from '../lib/keyboard'
import { AsidePicker } from '../components/AsidePicker'
import { DatePicker } from '../components/DatePicker'
import { FieldRow, Picker, accountGroups } from '../components/Picker'
import { AccountPicker, scrollToPicked } from '../components/AccountPicker'
import { groupCategories } from '../lib/categories'
import { useTripData } from '../components/Trips'
import { inFundOf, isPast, ownsStart, tripChoices, tripDates } from '../lib/trips'

/** A transfer that pays back what one account owes another, filled in from Home. */
type PayBack = { from: number; to: number; amount: number }

export default function TransactionForm({ id, startType, payBack, tripId }: { id?: number; startType?: EntryType; payBack?: PayBack; tripId?: number }) {
  // undefined = loading, null = not found / new
  const existing = useLiveQuery(async () => (id ? ((await db.transactions.get(id)) ?? null) : null), [id])
  if (id && existing === undefined) return <Header title="Edit transaction" back="/transactions" />
  if (id && existing === null)
    return (
      <>
        <Header title="Not found" back="/transactions" />
        <p className="px-4 text-slate-500">This transaction no longer exists.</p>
      </>
    )
  return <Form key={id ?? `new-${startType ?? ''}`} existing={existing ?? undefined} startType={payBack ? 'transfer' : tripId !== undefined ? 'expense' : startType} payBack={payBack} startTrip={tripId} />
}

function Form({ existing, startType, payBack, startTrip }: { existing?: Transaction; startType?: EntryType; payBack?: PayBack; startTrip?: number }) {
  const currency = useCurrency()
  const categories = useCategories()
  const accounts = useAccounts()
  /** Chosen on the way here, and it stays: a wrong one is deleted and added again. */
  const type: EntryType = existing?.type ?? startType ?? 'expense'
  const [amount, setAmount] = useState(existing || payBack ? centsToInput((existing ?? payBack)!.amount) : '')
  const [categoryId, setCategoryId] = useState<number | undefined>(existing?.categoryId)
  const [accountId, setAccountId] = useState<number | undefined>(existing?.accountId ?? payBack?.from)
  const [toAccountId, setToAccountId] = useState<number | undefined>(existing?.toAccountId ?? payBack?.to)
  /** Once you pick an account yourself, choosing a category no longer switches it to that category's fund. */
  const [accountPicked, setAccountPicked] = useState(!!existing)
  /** Card purchases: where money is set aside from, once chosen by hand (null for none). */
  const [asidePicked, setAsidePicked] = useState<number | null | undefined>(undefined)
  /** Spending another fund's money: who pays it back, once chosen by hand (null for nobody). */
  const [owedPicked, setOwedPicked] = useState<number | null | undefined>(undefined)
  /** Transfers: whether it pays back what's owed, once switched by hand. */
  const [paysBackPicked, setPaysBackPicked] = useState<boolean | undefined>(undefined)
  /** Transfers to a trip's fund: whether it's to pay the money back, once switched by hand. */
  const [lentPicked, setLentPicked] = useState<boolean | undefined>(undefined)
  const [date, setDate] = useState(existing?.date ?? today())
  const [note, setNote] = useState(existing?.note ?? '')
  const [description, setDescription] = useState(existing?.description ?? '')
  const [repeat, setRepeat] = useState<Frequency | 'never'>('never')
  const [tripId, setTripId] = useState(existing?.tripId ?? startTrip)
  const [tripPart, setTripPart] = useState(existing?.tripPart)
  /** Transfers in or out of the trips' account: whose money it is, once picked. */
  const [moveTripPicked, setMoveTripPicked] = useState<number | undefined>(undefined)
  const rule = useLiveQuery(async () => (existing?.recurringId ? ((await db.recurring.get(existing.recurringId)) ?? null) : null), [existing?.recurringId])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  // Banks that have funds aren't offered: their money lives in the funds.
  const activeAccounts = accounts ? postable(accounts, [existing?.accountId, existing?.toAccountId]) : []
  useEffect(() => {
    if (accountId === undefined && activeAccounts.length) setAccountId(activeAccounts[0].id)
  }, [accountId, activeAccounts])
  const isTransfer = type === 'transfer'
  const toChoices = activeAccounts.filter((a) => a.id !== accountId)
  useEffect(() => {
    // Keep a valid destination selected for transfers.
    if (isTransfer && (toAccountId === undefined || toAccountId === accountId) && toChoices.length) setToAccountId(toChoices[0].id)
  }, [isTransfer, toAccountId, accountId, toChoices])

  // What the account (a transfer's From account) has now, and after this. When editing, this entry itself is left out so it isn't counted twice.
  const balances = useBalances()?.balances
  const from = accounts?.find((a) => a.id === accountId)
  const fromBalance = from && balances?.get(from.id)
  const available =
    from === undefined || fromBalance === undefined || (from.card && !from.limit)
      ? undefined
      : fromBalance + (from.card ? from.limit! : 0) - (existing && existing.date <= today() ? accountDelta(existing, from.id) : 0)
  const after = available === undefined ? undefined : available + (type === 'income' ? 1 : -1) * (parseAmount(amount) ?? 0)

  // A trip's expense comes out of the trip's budget. When its money is saved in a fund, that fund pays, whatever the category.
  const tripData = useTripData()
  const trips = tripData?.trips
  const tripOptions = type === 'expense' && repeat === 'never' && trips ? tripChoices(trips, date, existing?.tripId ?? startTrip) : []
  const trip = tripOptions.find((t) => t.id === tripId)
  const tripFund = trip && activeAccounts.some((a) => a.id === trip.fundId) ? trip.fundId : undefined
  useEffect(() => {
    if (tripFund !== undefined && !accountPicked) setAccountId(tripFund)
  }, [tripFund, accountPicked])

  // Paying by card sets the same amount aside from a fund, to pay the card's bill with.
  const card = type === 'expense' ? accounts?.find((a) => a.id === accountId && a.card) : undefined
  const payFund = card && accounts ? payFundOf(accounts, card.id) : undefined
  const asideChoices = card && accounts ? postable(accounts, [existing?.asideFrom]).filter((a) => !a.card && a.id !== payFund?.id) : []
  const unchanged = !!existing && existing.accountId === accountId && existing.categoryId === categoryId && existing.tripId === trip?.id
  const asideFrom =
    asidePicked !== undefined ? (asidePicked ?? undefined) : unchanged ? existing.asideFrom : asideChoices.some((a) => a.id === tripFund) ? tripFund : defaultAside(categoryId, categories ?? [], accounts ?? [], asideChoices)

  // Paying from a fund that isn't the category's own: the category's fund owes it back.
  const lenders = type === 'expense' && !card && repeat === 'never' && accounts ? postable(accounts, [existing?.owedBy]).filter((a) => !a.card && a.id !== accountId) : []
  const usual = tripFund !== undefined ? (lenders.some((a) => a.id === tripFund) ? tripFund : undefined) : lenders.length ? defaultAside(categoryId, categories ?? [], accounts ?? [], lenders) : undefined
  const free = guiltFreeAccounts(accounts ?? [])
  const shouldPay = usual !== undefined && accountId !== undefined && free.has(usual) && free.has(accountId) ? undefined : usual
  const owedChoice = owedPicked !== undefined ? (owedPicked ?? undefined) : unchanged ? existing.owedBy : shouldPay
  const owedBy = lenders.some((a) => a.id === owedChoice) ? owedChoice : undefined
  const showOwed = lenders.length > 0 && (shouldPay !== undefined || owedBy !== undefined || owedPicked !== undefined)
  const nameOf = (id?: number) => accounts?.find((a) => a.id === id)?.name

  // A transfer to an account that's owed money can pay it back, whichever account it comes from.
  const loans = useLoans()
  const debts = isTransfer && repeat === 'never' && loans && accounts ? allOwed(loans.filter((t) => t.id !== existing?.id), accounts).filter((o) => o.to.id === toAccountId) : []
  /** The debt this was opened for (from Home, or saved before), or the From account's own, or the biggest. */
  const askedFor = existing ? (existing.payback ? (existing.paybackFor ?? existing.accountId) : undefined) : payBack?.to === toAccountId ? payBack?.from : undefined
  const debt = debts.find((o) => o.by.id === askedFor) ?? debts.find((o) => o.by.id === accountId) ?? debts[0]
  const owedNow = debt?.amount ?? 0
  // Another account's debt is only paid back if you say so: this may just be topping up the fund.
  const paysBack = !!debt && (paysBackPicked ?? (existing ? !!existing.payback : debt.by.id === askedFor || debt.by.id === accountId))

  // Money moved to a trip's fund from another account is to be paid back, unless switched off (as in the trip's Top up fund).
  const wasLent = existing?.type === 'transfer' && existing.owedBy !== undefined
  const canLend = isTransfer && repeat === 'never' && !paysBack && !from?.card && (wasLent || !!trips?.some((t) => t.fundId === toAccountId && toAccountId !== undefined && !isPast(t)))
  const lent = canLend && (lentPicked ?? (existing ? wasLent : true))

  // Trips share an account, so money moved in or out of it is for one of them. What the account pays back follows the trip it was for.
  const moveFund = isTransfer && repeat === 'never' ? accounts?.find((a) => a.id === [toAccountId, accountId].find((x) => x !== undefined && trips?.some((t) => t.fundId === x))) : undefined
  const movesIn = !!moveFund && moveFund.id === toAccountId
  const tripShare = (t: Trip) => (moveFund && tripData ? inFundOf(t, moveFund, tripData.txs, tripData.money) : 0)
  const wasFor = existing?.type === 'transfer' && moveFund ? trips?.find((t) => (existing.tripId === undefined ? ownsStart(t, moveFund) : t.id === existing.tripId)) : undefined
  const moveTrips = !moveFund || (!movesIn && paysBack) ? [] : (trips ?? []).filter((t) => t === wasFor || (t.fundId === moveFund.id && (!isPast(t) || (!movesIn && tripShare(t) !== 0))))
  const moveTrip = moveTrips.find((t) => t.id === moveTripPicked) ?? wasFor ?? moveTrips[0]

  const visibleCats = categories?.filter((c) => c.kind === type && (!c.archived || c.id === existing?.categoryId)) ?? []
  const catGroups = groupCategories(visibleCats)
  const catBox = useRef<HTMLDivElement>(null)
  const keyboard = useKeyboardHeight()
  const catsReady = catGroups.length > 0
  // When editing, scroll the category list so the chosen one is in view.
  useEffect(() => scrollToPicked(catBox.current), [catsReady])
  /** The main category whose subcategories are being chosen in the popup. */
  const [choosingCat, setChoosingCat] = useState<Category | null>(null)
  const pickCategory = (c: Category) => {
    setCategoryId(c.id)
    setError('')
    // A subcategory's own fund first, then its main category's.
    const fund = fundFor(accounts, c.id) ?? (c.parentId !== undefined ? fundFor(accounts, c.parentId) : undefined)
    if (fund && tripFund === undefined && !accountPicked && activeAccounts.some((a) => a.id === fund.id)) setAccountId(fund.id)
  }

  const accountLabel = isTransfer ? 'From' : type === 'income' ? 'Received in' : 'Paid from'

  /** What an edit changes, a line each: "Amount: ₱100.00 → ₱200.00". */
  const changesTo = (old: Transaction, data: Partial<Transaction>) => {
    const none = 'None'
    const names = (id?: number) => nameOf(id) ?? none
    const category = (id?: number) => categories?.find((c) => c.id === id)?.name ?? none
    const tripName = (id?: number) => trips?.find((t) => t.id === id)?.name ?? none
    const partName = (t: Partial<Transaction>) => trips?.find((x) => x.id === t.tripId)?.parts?.find((p) => p.key === t.tripPart)?.name ?? 'Other'
    const lines: [string, string, string][] = [
      ['Amount', formatMoney(old.amount, currency), formatMoney(data.amount!, currency)],
      [accountLabel, names(old.accountId), names(data.accountId)],
      ...(isTransfer ? [['To', names(old.toAccountId), names(data.toAccountId)] as [string, string, string]] : [['Category', category(old.categoryId), category(data.categoryId)] as [string, string, string]]),
      ['Trip', tripName(old.tripId), tripName(data.tripId)],
      ...(old.tripId === data.tripId ? [['Part of trip', partName(old), partName(data)] as [string, string, string]] : []),
      ['Set aside from', names(old.asideFrom), names(data.asideFrom)],
      ['Pay back from', names(old.owedBy), names(data.owedBy)],
      ['Pays back', formatMoney(old.payback ?? 0, currency), formatMoney(data.payback ?? 0, currency)],
      ['Date', dayLabel(old.date), dayLabel(data.date!)],
      ['Note', old.note || none, data.note || none],
    ]
    const changed = lines.filter(([, was, is]) => was !== is).map(([label, was, is]) => `${label}: ${was} → ${is}`)
    if ((old.description ?? '') !== (data.description ?? '')) changed.push('Description changed')
    return changed
  }

  const save = async () => {
    const cents = parseAmount(amount)
    if (!cents || cents <= 0) return setError('Enter an amount greater than zero.')
    if (!isTransfer && !categoryId) return setError('Pick a category.')
    if (!accountId) return setError('Pick an account.')
    if (isTransfer && (!toAccountId || toAccountId === accountId)) return setError('Pick two different accounts.')
    if (!date) return setError('Pick a date.')
    const data = isTransfer
      ? { type, amount: cents, categoryId: 0, accountId, toAccountId, date, note: note.trim(), ...(repeat === 'never' ? { payback: paysBack ? Math.min(cents, owedNow) : undefined, paybackFor: paysBack && debt.by.id !== accountId ? debt.by.id : undefined, owedBy: lent ? toAccountId : undefined, tripId: moveTrips.length ? moveTrip?.id : undefined, tripPart: undefined, description: undefined } : {}) }
      : { type, amount: cents, categoryId: categoryId!, accountId, toAccountId: undefined, date, note: note.trim(), ...(card && payFund && asideFrom !== undefined ? { asideFrom, asideTo: payFund.id } : { asideFrom: undefined, asideTo: undefined }), ...(repeat === 'never' ? { owedBy, payback: undefined, paybackFor: undefined, tripId: trip?.id, tripPart: trip?.parts?.some((p) => p.key === tripPart) ? tripPart : undefined, description: description.trim() || undefined } : {}) }
    if (existing) {
      const old = existing as unknown as Record<string, unknown>
      if (Object.entries(data).every(([k, v]) => (old[k] ?? '') === (v ?? ''))) return goBack('/')
      if (!(await ask({ title: 'Save these changes?', text: changesTo(existing, data).join('\n') || undefined, yes: 'Save' }))) return
    }
    setSaving(true)
    if (existing) await db.transactions.update(existing.id, data)
    else if (repeat !== 'never') {
      // The rule creates this first transaction itself (if the date isn't in the future).
      await db.recurring.add({ ...data, frequency: repeat, startDate: date, nextDate: date, active: true })
      await runRecurring()
    } else await db.transactions.add({ ...data, createdAt: Date.now() })
    await (type === 'expense' ? checkBudgetAlerts() : checkCardAlerts()).catch(console.error)
    goBack('/')
  }

  const remove = async () => {
    if (!existing || !(await ask({ title: 'Delete this transaction?', text: 'This cannot be undone.', yes: 'Delete' }))) return
    await removeRecord('transactions', existing.id)
    goBack('/transactions')
  }

  return (
    <>
      <Header
        title={`${existing ? 'Edit' : 'Add'} ${type}`}
        back="/"
        right={
          existing && (
            <button aria-label="Delete transaction" onClick={remove} className="rounded-full p-2 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40">
              <Trash2 size={20} />
            </button>
          )
        }
      />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
        className="space-y-5 px-4 pb-32"
      >
        <label className="block text-center">
          <span className="sr-only">Amount</span>
          <div className="flex items-baseline justify-center gap-1">
            <span className="text-3xl font-semibold text-slate-400">{currencySymbol(currency)}</span>
            <input
              inputMode="decimal"
              enterKeyHint="done"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value)
                setError('')
              }}
              placeholder="0.00"
              className={`w-full max-w-[14rem] bg-transparent text-center text-5xl font-bold tracking-tight tabular-nums outline-none placeholder:text-slate-300 dark:placeholder:text-slate-700 ${type === 'income' ? 'text-positive' : ''}`}
            />
          </div>
        </label>

        {available !== undefined && after !== undefined && (
          <div className="!mt-3 flex justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
            <p>
              Available
              <span className={`block text-sm font-medium tabular-nums ${available < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-200'}`}>{formatMoney(available, currency)}</span>
            </p>
            <p className="text-right">
              Balance after
              <span className={`block text-sm font-medium tabular-nums ${after < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-200'}`}>{formatMoney(after, currency)}</span>
            </p>
          </div>
        )}

        {isTransfer && activeAccounts.length < 2 && (
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            Transfers move money between two of your accounts. <button type="button" onClick={() => navigate('/settings/accounts')} className="font-semibold underline">Add another account</button> first.
          </p>
        )}

        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-medium text-slate-600 dark:text-slate-300">{accountLabel}{nameOf(accountId) && <>: <span className="font-semibold text-slate-900 dark:text-white">{nameOf(accountId)}</span></>}</legend>
          {accounts && (
            <AccountPicker
              accounts={accounts}
              options={activeAccounts}
              value={accountId}
              currency={currency}
              onChange={(id) => {
                setAccountId(id)
                setAccountPicked(true)
              }}
            />
          )}
        </fieldset>

        {!isTransfer && (
        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-medium text-slate-600 dark:text-slate-300">Category</legend>
          <div ref={catBox} className={tileRow}>
            {catGroups.map(({ category: c, subs }) => {
              const sub = subs.find((s) => s.id === categoryId)
              const selected = c.id === categoryId || !!sub
              const shown = sub ?? c
              return (
                <button
                  type="button"
                  key={c.id}
                  onClick={() => (subs.length ? setChoosingCat(c) : pickCategory(c))}
                  aria-pressed={selected}
                  aria-haspopup={subs.length ? 'dialog' : undefined}
                  className={tileCls(selected)}
                >
                  <TileFace icon={shown.icon} name={shown.name} under={sub ? c.name : undefined} />
                  {subs.length > 0 && <ChevronDown size={12} className="absolute right-1.5 top-1.5 text-slate-400" />}
                </button>
              )
            })}
          </div>
          <button type="button" onClick={() => navigate('/settings/categories')} className="mt-2 text-sm font-medium text-accent">
            Edit categories
          </button>
          <Sheet open={!!choosingCat} onClose={() => setChoosingCat(null)} title={choosingCat ? `${choosingCat.icon} ${choosingCat.name}: choose one` : ''}>
            <div className="-mx-2 divide-y divide-slate-100 dark:divide-slate-800">
              {choosingCat &&
                [
                  // The main category itself only when editing a transaction already on it.
                  ...(existing?.categoryId === choosingCat.id ? [choosingCat] : []),
                  ...(catGroups.find((g) => g.category.id === choosingCat.id)?.subs ?? []),
                ].map((s) => (
                  <button
                    type="button"
                    key={s.id}
                    onClick={() => {
                      pickCategory(s)
                      setChoosingCat(null)
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <CategoryIcon icon={s.icon} size={34} />
                    <span className="min-w-0 flex-1 truncate font-medium">{s.id === choosingCat.id ? `${s.name} (general)` : s.name}</span>
                    <Check size={18} className={`shrink-0 text-accent ${s.id === categoryId ? '' : 'invisible'}`} />
                  </button>
                ))}
            </div>
          </Sheet>
        </fieldset>
        )}

        {moveTrips.length > 1 && (
          <FieldRow label={movesIn ? 'For trip' : 'From trip'}>
            <Picker
              title={movesIn ? 'For trip' : 'From trip'}
              value={moveTrip ? String(moveTrip.id) : ''}
              onChange={(v) => setMoveTripPicked(Number(v))}
              groups={[{ options: moveTrips.map((t) => ({ value: String(t.id), label: t.name, note: tripDates(t), end: `${tripShare(t) < 0 ? '-' : ''}${formatMoney(Math.abs(tripShare(t)), currency)}` })) }]}
            />
          </FieldRow>
        )}

        {tripOptions.length > 0 && (
          <div className="space-y-3">
            <FieldRow label="Trip">
              <Picker
                title="Trip"
                value={trip ? String(trip.id) : ''}
                onChange={(v) => {
                  setTripId(v ? Number(v) : undefined)
                  setTripPart(undefined)
                }}
                groups={[{ options: [{ value: '', label: 'None' }, ...tripOptions.map((t) => ({ value: String(t.id), label: t.name, note: tripDates(t) }))] }]}
              />
            </FieldRow>
            {trip?.parts?.length ? (
              <FieldRow label="Part of trip">
                <Picker title="Part of trip" value={trip.parts.some((p) => p.key === tripPart) ? tripPart! : ''} onChange={(v) => setTripPart(v || undefined)} groups={[{ options: [...trip.parts.map((p) => ({ value: p.key, label: p.name })), { value: '', label: 'Other' }] }]} />
              </FieldRow>
            ) : null}
            {trip && <p className="text-right text-xs text-slate-500 dark:text-slate-400">Counts in the trip's budget, not your monthly ones.</p>}
          </div>
        )}

        {card && accounts && <AsidePicker accounts={accounts} options={asideChoices} payFund={payFund} value={asideFrom} onChange={setAsidePicked} currency={currency} />}

        {showOwed && accounts && (
          <div>
            <FieldRow label="Pay back from">
              <Picker
                title="Pay back from"
                value={owedBy === undefined ? '' : String(owedBy)}
                onChange={(v) => setOwedPicked(v ? Number(v) : null)}
                groups={[
                  { options: [{ value: '', label: 'None' }] },
                  ...accountGroups(accounts, { allowed: new Set(lenders.map((a) => a.id)), extra: (a) => ({ end: balances && formatMoney(balances.get(a.id) ?? 0, currency) }) }),
                ]}
              />
            </FieldRow>
            {owedBy !== undefined && (
              <p className="mt-1.5 text-right text-xs text-amber-600 dark:text-amber-400">
                {nameOf(owedBy)} will owe {nameOf(accountId)}. Home reminds you until it's paid back.
              </p>
            )}
          </div>
        )}

        {isTransfer && (
          <fieldset className="min-w-0">
            <legend className="mb-2 text-sm font-medium text-slate-600 dark:text-slate-300">To{nameOf(toAccountId) && <>: <span className="font-semibold text-slate-900 dark:text-white">{nameOf(toAccountId)}</span></>}</legend>
            {accounts && <AccountPicker accounts={accounts} options={toChoices} value={toAccountId} currency={currency} onChange={setToAccountId} />}
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Doesn't count as income or spending.</p>
          </fieldset>
        )}

        {debt && (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium">Pays back {nameOf(toAccountId)}</p>
              <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{formatMoney(owedNow, currency)} owed by {debt.by.name}</p>
              {paysBack && debt.by.id !== accountId && <p className="text-xs text-slate-500 dark:text-slate-400">{nameOf(accountId)} pays it instead of {debt.by.name}.</p>}
            </div>
            <Switch on={paysBack} onChange={setPaysBackPicked} label={`Pays back ${nameOf(toAccountId)}`} />
          </div>
        )}

        {canLend && (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium">Pay back {nameOf(accountId)}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{lent ? `${nameOf(toAccountId)} owes it. It's in To pay back until it's paid.` : 'Not added to To pay back.'}</p>
            </div>
            <Switch on={lent} onChange={setLentPicked} label={`Pay back ${nameOf(accountId)}`} />
          </div>
        )}

        {rule && (
          <button type="button" onClick={() => navigate('/settings/recurring')} className="flex w-full items-center gap-2 rounded-xl bg-soft px-3 py-2.5 text-left text-sm text-on-soft">
            <Repeat size={16} className="shrink-0" />
            <span className="flex-1">
              <span className="block font-medium">{FREQUENCY_LABEL[rule.frequency]} repeat</span>
              <span className="block text-xs">Changes only affect this one</span>
            </span>
            <span className="font-semibold">Manage</span>
          </button>
        )}

        <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-3">
          <span className="text-sm font-medium text-slate-600 dark:text-slate-300">Date</span>
          <DatePicker value={date} onChange={setDate} />
          <label htmlFor="tx-note" className="text-sm font-medium text-slate-600 dark:text-slate-300">Note</label>
          <input id="tx-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={isTransfer ? 'e.g. Bills money' : 'e.g. Weekly shop'} maxLength={80} className={inputCls} />
          {(trip || (type === 'expense' && existing?.description)) && (
            <>
              <label htmlFor="tx-description" className="self-start pt-3 text-sm font-medium text-slate-600 dark:text-slate-300">Description</label>
              <textarea id="tx-description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional" rows={3} maxLength={500} className={`${inputCls} block resize-none`} />
            </>
          )}
          {!existing && (
            <>
              <span className="text-sm font-medium text-slate-600 dark:text-slate-300">Repeat</span>
              <Picker title="Repeat" value={repeat} onChange={(v) => setRepeat(v as Frequency | 'never')} groups={[{ options: [{ value: 'never', label: 'Never' }, ...(Object.keys(FREQUENCY_LABEL) as Frequency[]).map((f) => ({ value: f, label: FREQUENCY_LABEL[f] }))] }]} />
            </>
          )}
        </div>

        <div style={{ bottom: keyboard }} className="fixed inset-x-0 bottom-0 z-30 glass-bar border-t border-white/60 px-4 pb-[max(env(safe-area-inset-bottom),1rem)] pt-3 dark:border-white/10">
          <div className="mx-auto max-w-[30rem]">
            {error && <p role="alert" className="mb-2 text-center text-sm font-medium text-rose-600 dark:text-rose-400">{error}</p>}
            <button type="submit" disabled={saving} className={`${btnPrimary} w-full`}>
              {existing ? 'Save changes' : repeat !== 'never' ? `Add ${FREQUENCY_LABEL[repeat].toLowerCase()} ${type}` : `Add ${type}`}
            </button>
          </div>
        </div>
      </form>
    </>
  )
}
