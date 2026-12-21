import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ChevronDown, Repeat, Trash2 } from 'lucide-react'
import { CategoryIcon, Header, Segmented, Sheet, btnPrimary, inputCls, TileFace, tileCls, tileRow } from '../components/ui'
import { db, type Category, type EntryType, type Frequency, type Transaction, removeRecord } from '../lib/db'
import { today } from '../lib/dates'
import { accountDelta, useAccounts, useBalances, useCategories } from '../lib/hooks'
import { centsToInput, currencySymbol, formatMoney, parseAmount } from '../lib/money'
import { goBack, navigate } from '../lib/router'
import { useCurrency } from '../lib/settings'
import { FREQUENCY_LABEL, runRecurring } from '../lib/recurring'
import { checkBudgetAlerts } from '../lib/alerts'
import { fundFor, postable } from '../lib/funds'
import { defaultAside, payFundOf } from '../lib/cards'
import { useKeyboardHeight } from '../lib/keyboard'
import { AsidePicker } from '../components/AsidePicker'
import { DatePicker } from '../components/DatePicker'
import { Picker } from '../components/Picker'
import { AccountPicker, scrollToPicked } from '../components/AccountPicker'
import { groupCategories } from '../lib/categories'

export default function TransactionForm({ id, startType }: { id?: number; startType?: EntryType }) {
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
  return <Form key={id ?? `new-${startType ?? ''}`} existing={existing ?? undefined} startType={startType} />
}

function Form({ existing, startType }: { existing?: Transaction; startType?: EntryType }) {
  const currency = useCurrency()
  const categories = useCategories()
  const accounts = useAccounts()
  const [type, setType] = useState<EntryType>(existing?.type ?? startType ?? lastAddType())
  const [amount, setAmount] = useState(existing ? centsToInput(existing.amount) : '')
  const [categoryId, setCategoryId] = useState<number | undefined>(existing?.categoryId)
  const [accountId, setAccountId] = useState<number | undefined>(existing?.accountId)
  const [toAccountId, setToAccountId] = useState<number | undefined>(existing?.toAccountId)
  /** Once you pick an account yourself, choosing a category no longer switches it to that category's fund. */
  const [accountPicked, setAccountPicked] = useState(!!existing)
  /** Card purchases: where money is set aside from, once chosen by hand (null for none). */
  const [asidePicked, setAsidePicked] = useState<number | null | undefined>(undefined)
  const [date, setDate] = useState(existing?.date ?? today())
  const [note, setNote] = useState(existing?.note ?? '')
  const [repeat, setRepeat] = useState<Frequency | 'never'>('never')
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

  // What the From account has to give. When editing, this transfer itself is left out so it isn't counted twice.
  const balances = useBalances()?.balances
  const from = isTransfer ? accounts?.find((a) => a.id === accountId) : undefined
  const fromBalance = from && balances?.get(from.id)
  const available =
    from === undefined || fromBalance === undefined || (from.card && !from.limit)
      ? undefined
      : fromBalance + (from.card ? from.limit! : 0) - (existing && existing.date <= today() ? accountDelta(existing, from.id) : 0)
  const after = available === undefined ? undefined : available - (parseAmount(amount) ?? 0)

  // Paying by card sets the same amount aside from a fund, to pay the card's bill with.
  const card = type === 'expense' ? accounts?.find((a) => a.id === accountId && a.card) : undefined
  const payFund = card && accounts ? payFundOf(accounts, card.id) : undefined
  const asideChoices = card && accounts ? postable(accounts, [existing?.asideFrom]).filter((a) => !a.card && a.id !== payFund?.id) : []
  const unchanged = !!existing && existing.accountId === accountId && existing.categoryId === categoryId
  const asideFrom =
    asidePicked !== undefined ? (asidePicked ?? undefined) : unchanged ? existing.asideFrom : defaultAside(categoryId, categories ?? [], accounts ?? [], asideChoices)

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
    if (fund && !accountPicked && activeAccounts.some((a) => a.id === fund.id)) setAccountId(fund.id)
  }

  const changeType = (t: EntryType) => {
    setType(t)
    if (!existing) localStorage.setItem(ADD_TYPE_KEY, t)
    setError('')
    if (categories?.find((c) => c.id === categoryId)?.kind !== t) setCategoryId(undefined)
  }

  const save = async () => {
    const cents = parseAmount(amount)
    if (!cents || cents <= 0) return setError('Enter an amount greater than zero.')
    if (!isTransfer && !categoryId) return setError('Pick a category.')
    if (!accountId) return setError('Pick an account.')
    if (isTransfer && (!toAccountId || toAccountId === accountId)) return setError('Pick two different accounts.')
    if (!date) return setError('Pick a date.')
    setSaving(true)
    const data = isTransfer
      ? { type, amount: cents, categoryId: 0, accountId, toAccountId, date, note: note.trim() }
      : { type, amount: cents, categoryId: categoryId!, accountId, toAccountId: undefined, date, note: note.trim(), ...(card && payFund && asideFrom !== undefined ? { asideFrom, asideTo: payFund.id } : { asideFrom: undefined, asideTo: undefined }) }
    if (existing) await db.transactions.update(existing.id, data)
    else if (repeat !== 'never') {
      // The rule creates this first transaction itself (if the date isn't in the future).
      await db.recurring.add({ ...data, frequency: repeat, startDate: date, nextDate: date, active: true })
      await runRecurring()
    } else await db.transactions.add({ ...data, createdAt: Date.now() })
    if (type === 'expense') await checkBudgetAlerts().catch(console.error)
    goBack('/')
  }

  const remove = async () => {
    if (!existing || !confirm('Delete this transaction? This cannot be undone.')) return
    await removeRecord('transactions', existing.id)
    goBack('/transactions')
  }

  return (
    <>
      <Header
        title={existing ? 'Edit transaction' : 'Add transaction'}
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
        <Segmented
          value={type}
          onChange={changeType}
          options={[
            { value: 'expense', label: 'Expense' },
            { value: 'income', label: 'Income' },
            { value: 'transfer', label: 'Transfer' },
          ]}
        />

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

        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-medium text-slate-600 dark:text-slate-300">{isTransfer ? 'From' : 'Account'}</legend>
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

        {card && accounts && <AsidePicker accounts={accounts} options={asideChoices} payFund={payFund} value={asideFrom} onChange={setAsidePicked} currency={currency} />}

        {isTransfer && (
          <fieldset className="min-w-0">
            <legend className="mb-2 text-sm font-medium text-slate-600 dark:text-slate-300">To</legend>
            {accounts && <AccountPicker accounts={accounts} options={toChoices} value={toAccountId} currency={currency} onChange={setToAccountId} />}
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Doesn't count as income or spending.</p>
          </fieldset>
        )}

        {rule && (
          <button type="button" onClick={() => navigate('/settings/recurring')} className="flex w-full items-center gap-2 rounded-xl bg-soft px-3 py-2.5 text-left text-sm text-on-soft">
            <Repeat size={16} />
            <span className="flex-1">Created by a {FREQUENCY_LABEL[rule.frequency].toLowerCase()} repeat. Changes here only affect this one.</span>
            <span className="font-semibold">Manage</span>
          </button>
        )}

        <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-3">
          <span className="text-sm font-medium text-slate-600 dark:text-slate-300">Date</span>
          <DatePicker value={date} onChange={setDate} />
          <label htmlFor="tx-note" className="text-sm font-medium text-slate-600 dark:text-slate-300">Note</label>
          <input id="tx-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={isTransfer ? 'e.g. Bills money' : 'e.g. Weekly shop'} maxLength={80} className={inputCls} />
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

const ADD_TYPE_KEY = 'tbg.addType'
/** Add transaction opens on the type you used last (Expense, Income or Transfer). */
function lastAddType(): EntryType {
  const t = localStorage.getItem(ADD_TYPE_KEY)
  return t === 'income' || t === 'transfer' ? t : 'expense'
}
