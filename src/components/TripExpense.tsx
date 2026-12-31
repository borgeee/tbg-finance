import { checkCardAlerts } from '../lib/alerts'
import { ask } from '../lib/ask'
import { useEffect, useRef, useState } from 'react'
import { payFundOf } from '../lib/cards'
import { groupCategories } from '../lib/categories'
import { today } from '../lib/dates'
import { db, removeRecord, type Account, type Category, type Transaction, type Trip } from '../lib/db'
import { postable } from '../lib/funds'
import { centsToInput, formatMoney, parseAmount } from '../lib/money'
import { useCurrency } from '../lib/settings'
import { Amounts } from './Amounts'
import { DatePicker } from './DatePicker'
import { FieldRow, Picker, accountGroups, categoryGroups } from './Picker'
import { AmountField } from './Trips'
import { Sheet, Switch, TileFace, btnDanger, btnPrimary, inputCls, tileCls } from './ui'

interface Props {
  trip: Trip
  /** The expense to change; a new one when missing. */
  expense?: Transaction
  /** The trip's budget left, with `expense` counted. */
  left: number
  /** What the trip has in its fund to spend, with `expense` counted. */
  free?: number
  money: { accounts: Account[]; balances: Map<number, number> }
  categories: Category[]
  onClose: () => void
}

/** The popup to add an expense to a trip, or change one. */
export function TripExpenseSheet({ open, ...props }: Props & { open: boolean }) {
  return (
    <Sheet open={open} onClose={props.onClose} title={props.expense ? 'Edit expense' : 'Add expense'}>
      {open && <ExpenseForm {...props} />}
    </Sheet>
  )
}

/** What a trip's expense can be for: the subcategories of Travel, and the one it already has. Undefined without any, for all to be offered. */
function travelCategories(categories: Category[], current?: number) {
  const main = groupCategories(categories).find((g) => g.category.kind === 'expense' && !g.category.archived && /travel|trip/i.test(g.category.name))
  const subs = main?.subs.filter((c) => !c.archived || c.id === current) ?? []
  if (!subs.length) return undefined
  const own = categories.find((c) => c.id === current)
  return own && !subs.includes(own) ? [...subs, own] : subs
}

function ExpenseForm({ trip, expense, left, free, money, categories, onClose }: Props) {
  const currency = useCurrency()
  const [amount, setAmount] = useState(expense ? centsToInput(expense.amount) : '')
  const [categoryId, setCategoryId] = useState(expense?.categoryId)
  const sources = postable(money.accounts, [expense?.accountId])
  const fund = money.accounts.find((a) => a.id === trip.fundId)
  const [accountId, setAccountId] = useState(expense?.accountId ?? sources.find((a) => a.id === fund?.id)?.id)
  /** Paid from another account: whether the trip's fund is to pay it back. */
  const [owed, setOwed] = useState(expense && expense.accountId !== fund?.id ? expense.owedBy !== undefined : true)
  const [part, setPart] = useState(expense?.tripPart ?? '')
  const [date, setDate] = useState(expense?.date ?? today())
  const [note, setNote] = useState(expense?.note ?? '')
  const [description, setDescription] = useState(expense?.description ?? '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const tileBox = useRef<HTMLDivElement>(null)
  useEffect(() => {
    tileBox.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [])
  const tiles = travelCategories(categories, expense?.categoryId)
  const cents = parseAmount(amount) ?? 0
  const account = sources.find((a) => a.id === accountId)
  const sameAccount = expense?.accountId === accountId
  const canOwe = !!account && !account.card && !!fund && account.id !== fund.id
  // On a card, the same amount is set aside from the trip's fund to pay the card with.
  const payFund = account?.card ? payFundOf(money.accounts, account.id) : undefined
  const aside = !account?.card
    ? {}
    : sameAccount
      ? { asideFrom: expense?.asideFrom, asideTo: expense?.asideTo }
      : payFund && fund
        ? { asideFrom: fund.id, asideTo: payFund.id }
        : {}
  const paying = account?.card ? money.accounts.find((a) => a.id === aside.asideFrom) : account
  const counted = expense && expense.date <= today() && (expense.asideFrom ?? expense.accountId) === paying?.id ? expense.amount : 0
  const signed = (n: number) => (n < 0 ? `-${formatMoney(-n, currency)}` : formatMoney(n, currency))
  /** Shown only when it goes over, or when there's no account to show the balance of. */
  const budgetAfter = left + (expense?.amount ?? 0) - cents
  /** Whether it comes out of the trip's money: paid from its fund, or to be paid back by it. */
  const wasOurs = !!expense && !!fund && ((expense.asideFrom ?? expense.accountId) === fund.id || expense.owedBy === fund.id)
  const isOurs = !!fund && (paying?.id === fund.id || (canOwe && owed))
  const freeAfter = (free ?? 0) + (wasOurs && expense.date <= today() ? expense.amount : 0) - (isOurs && date <= today() ? cents : 0)
  const row = (label: string, n: number) => ({ label, value: signed(n), red: n < 0 })
  const fix = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setError('')
  }

  const save = async () => {
    if (cents <= 0) return setError('Enter an amount greater than zero.')
    if (!categoryId) return setError('Pick a category.')
    if (!account) return setError('Choose the account it was paid from.')
    if (!date) return setError('Pick a date.')
    setSaving(true)
    const data = {
      type: 'expense' as const,
      amount: cents,
      categoryId,
      accountId: account.id,
      date,
      note: note.trim(),
      description: description.trim() || undefined,
      tripId: trip.id,
      tripPart: trip.parts?.some((p) => p.key === part) ? part : undefined,
      asideFrom: aside.asideFrom,
      asideTo: aside.asideTo,
      owedBy: canOwe && owed ? ((sameAccount && expense?.owedBy) || fund!.id) : undefined,
    }
    if (expense) await db.transactions.update(expense.id, data)
    else await db.transactions.add({ ...data, createdAt: Date.now() } as Transaction)
    await checkCardAlerts().catch(console.error)
    onClose()
  }
  const remove = async () => {
    if (!expense || !(await ask({ title: 'Delete this expense?', text: 'This cannot be undone.', yes: 'Delete' }))) return
    await removeRecord('transactions', expense.id)
    onClose()
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className="space-y-3">
      {tiles ? (
        // Four equal squares fit; with more, the row scrolls sideways.
        <div
          role="group"
          aria-label="Category"
          ref={tileBox}
          className="-mx-1 grid snap-x scroll-px-1 auto-cols-[calc((100%-1.5rem)/4)] grid-flow-col gap-2 overflow-x-auto overscroll-x-contain px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {tiles.map((c) => (
            <button type="button" key={c.id} aria-pressed={c.id === categoryId} onClick={() => fix(setCategoryId)(c.id)} className={`${tileCls(c.id === categoryId)} aspect-square !h-auto !scroll-ml-0 !px-1`}>
              <TileFace icon={c.icon} name={c.name} />
            </button>
          ))}
        </div>
      ) : (
        <FieldRow label="Category">
          <Picker title="Category" value={String(categoryId ?? '')} onChange={(v) => fix(setCategoryId)(Number(v))} groups={categoryGroups(categories.filter((c) => c.kind === 'expense' && (!c.archived || c.id === expense?.categoryId)))} />
        </FieldRow>
      )}
      <FieldRow label="Paid from">
        <Picker
          title="Paid from"
          value={String(accountId ?? '')}
          onChange={(v) => fix(setAccountId)(Number(v))}
          groups={accountGroups(money.accounts, { allowed: new Set(sources.map((a) => a.id)), extra: (a) => (a.card ? {} : { end: signed(money.balances.get(a.id) ?? 0) }) })}
        />
      </FieldRow>
      {!!trip.parts?.length && (
        <FieldRow label="Part of trip">
          <Picker title="Part of trip" value={part} onChange={setPart} groups={[{ options: [...trip.parts.map((p) => ({ value: p.key, label: p.name })), { value: '', label: 'Other' }] }]} />
        </FieldRow>
      )}
      <FieldRow label="Date"><DatePicker value={date} onChange={fix(setDate)} /></FieldRow>
      <FieldRow label="Note"><input aria-label="Expense note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" maxLength={80} className={inputCls} /></FieldRow>
      <FieldRow label="Description"><textarea aria-label="Description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional" rows={2} maxLength={500} className={`${inputCls} block resize-none`} /></FieldRow>
      <AmountField label="Expense amount" value={amount} onChange={fix(setAmount)} />
      {canOwe && (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">Pay back {account.name}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{owed ? 'Added to To pay back on Home.' : 'Not added to To pay back.'}</p>
          </div>
          <Switch on={owed} onChange={setOwed} label={`Pay back ${account.name}`} />
        </div>
      )}
      <Amounts rows={[...(!paying || budgetAfter < 0 ? [budgetAfter < 0 ? { ...row('Over budget after', -budgetAfter), red: true } : row('Budget left after', budgetAfter)] : []), ...(free !== undefined && (isOurs || wasOurs) ? [row('Free to spend after', freeAfter)] : []), ...(paying && (paying.id !== fund?.id || free === undefined) ? [row(`${paying.name} after`, (money.balances.get(paying.id) ?? 0) + counted - (date <= today() ? cents : 0))] : [])]} />
      {account?.card && paying && <p className="text-xs text-slate-500 dark:text-slate-400">Set aside from {paying.name} to pay {account.name}.</p>}
      {error && <p role="alert" className="text-sm font-medium text-rose-600 dark:text-rose-400">{error}</p>}
      <div className="flex gap-2">
        {expense && <button type="button" onClick={remove} className={btnDanger}>Delete</button>}
        <button type="submit" disabled={saving} className={`${btnPrimary} flex-1`}>{expense ? 'Save expense' : 'Add expense'}</button>
      </div>
    </form>
  )
}
