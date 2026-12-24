import { ask } from '../lib/ask'
import { useRememberedSet } from '../lib/remember'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronDown, Pencil, Plus } from 'lucide-react'
import { Card, Header, Sheet, Switch, btnDanger, btnPrimary, btnSecondary, inputCls } from '../components/ui'
import { db, type Account, type Category, removeRecord } from '../lib/db'
import { computeBalances, txsTouching, useAccounts, useBalances, useCategories } from '../lib/hooks'
import { centsToInput, currencySymbol, formatMoney, parseAmount } from '../lib/money'
import { useCurrency } from '../lib/settings'
import { FieldRow, Picker, categoryGroups } from '../components/Picker'
import { payFundOf } from '../lib/cards'
import { DayPicker } from '../components/DatePicker'
import { ReorderTitle, useReordering } from '../components/ReorderTitle'
import { SortableList } from '../components/SortableList'
import { nextOrder, reorderAccounts } from '../lib/reorder'
import { externalIn, grouped, startBalance } from '../lib/funds'
import { cardUse } from '../lib/cards'
import { CardUseRows } from '../components/CardsCard'
import { isGuiltFree } from '../lib/guiltFree'

const label = 'mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300'

export default function Accounts() {
  const accounts = useAccounts()
  const data = useBalances()
  const categories = useCategories()
  const currency = useCurrency()
  const [draft, setDraft] = useState<Partial<Account> | null>(null)
  /** Banks whose funds are showing (all collapsed to start). */
  const [open, setOpen] = useRememberedSet('open.accounts')
  const toggle = (id: number) => setOpen((s) => {
    const n = new Set(s)
    n.has(id) ? n.delete(id) : n.add(id)
    return n
  })
  const reordering = useReordering()
  const groups = accounts ? grouped(accounts) : []
  /** Everything in every account, funds included (the same total as on Insights). */
  const total = data ? groups.reduce((s, g) => s + (data.totals.get(g.account.id) ?? 0), 0) : 0

  const amount = (a: Account, hasFunds: boolean) => {
    const v = (hasFunds ? data?.totals : data?.balances)?.get(a.id) ?? 0
    if (!data) return null
    return (
      <span className={`shrink-0 text-sm tabular-nums ${v < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}`}>
        {!hasFunds && a.openingBalance === undefined && !v ? 'No balance set' : formatMoney(v, currency)}
      </span>
    )
  }

  /** Under the name: the balance it started with. What's beside it is the balance now. */
  const start = (a: Account) => {
    const v = a.card ? 0 : startBalance(a)
    return v ? <span className="block text-xs tabular-nums text-slate-500 dark:text-slate-400">Start {formatMoney(v, currency)}</span> : null
  }

  return (
    <>
      <Header
        title="Accounts"
        back="/settings"
        right={
          <button aria-label="Add account" onClick={() => setDraft({ name: '', icon: '🏦' })} className="rounded-full p-2 text-accent hover:bg-soft">
            <Plus size={22} />
          </button>
        }
      />
      <div className="space-y-3 px-4">
        {data && groups.length > 0 && (
          <Card className="flex items-baseline justify-between gap-3 p-4">
            <span className="font-semibold">Total</span>
            <span className={`text-lg font-semibold tabular-nums ${total < 0 ? 'text-rose-600 dark:text-rose-400' : ''}`}>{formatMoney(total, currency)}</span>
          </Card>
        )}
        <div>
        <ReorderTitle title="Your accounts" mode={reordering} show={(accounts?.length ?? 0) > 1} />
        <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
          <SortableList items={groups.map((g) => g.account)} mode={reordering} onReorder={reorderAccounts} label={(a) => a.name}>
            {(a) => {
              const funds = groups.find((g) => g.account.id === a.id)?.funds ?? []
              return (
                <div>
                  <button
                    onClick={() => (funds.length || a.card ? toggle(a.id) : setDraft(a))}
                    aria-expanded={funds.length || a.card ? open.has(a.id) : undefined}
                    className={`flex w-full items-center gap-3 py-3.5 pl-1 pr-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 ${a.archived ? 'opacity-50' : ''}`}
                  >
                    <span className="text-xl">{a.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{a.name}</span>
                      {funds.length > 0 && <span className="block text-xs text-slate-500 dark:text-slate-400">{funds.length} {funds.length === 1 ? 'fund' : 'funds'}</span>}
                      {funds.length === 0 && start(a)}
                    </span>
                    {a.archived && <span className="text-xs text-slate-500">Hidden</span>}
                    {amount(a, funds.length > 0)}
                    {(funds.length > 0 || a.card) && <ChevronDown size={18} className={`-mr-1 shrink-0 text-slate-400 transition-transform ${open.has(a.id) ? 'rotate-180' : ''}`} />}
                  </button>
                  {a.card && funds.length === 0 && open.has(a.id) && data && (
                    <div className="border-t border-slate-100 pt-1 dark:border-slate-800">
                      <CardUseRows {...cardUse(a, data.balances.get(a.id) ?? 0)} currency={currency} className="pl-3 pr-4" />
                      <div className={`${reordering.on ? 'hidden' : ''} border-t border-slate-100 py-2 pl-1 pr-4 dark:border-slate-800`}>
                        <button onClick={() => setDraft(a)} aria-label={`Edit ${a.name}`} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-accent hover:bg-soft">
                          <Pencil size={14} /> Edit
                        </button>
                      </div>
                    </div>
                  )}
                  {funds.length > 0 && open.has(a.id) && (
                    <div className="border-t border-slate-100 dark:border-slate-800">
                      <SortableList items={funds} mode={reordering} inner onReorder={reorderAccounts} label={(f) => f.name}>
                        {(f) => {
                          return (
                            <button onClick={() => setDraft(f)} className={`flex w-full items-center gap-3 py-2.5 pl-1 pr-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 ${f.archived ? 'opacity-50' : ''}`}>
                              <span className="text-lg">{f.icon}</span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium">{f.name}</span>
                                {start(f)}
                              </span>
                              {f.archived && <span className="text-xs text-slate-500">Hidden</span>}
                              {amount(f, false)}
                            </button>
                          )
                        }}
                      </SortableList>
                      <div className={`${reordering.on ? 'hidden' : 'flex'} justify-between gap-2 whitespace-nowrap border-t border-slate-100 py-2 pl-1 pr-2 dark:border-slate-800`}>
                        <button onClick={() => setDraft(a)} aria-label={`Edit ${a.name}`} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-accent hover:bg-soft">
                          <Pencil size={14} /> Edit
                        </button>
                        <button onClick={() => setDraft({ name: `${a.name} `, icon: '💰', parentId: a.id })} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-accent hover:bg-soft">
                          <Plus size={14} /> Add fund
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            }}
          </SortableList>
        </Card>
        </div>
      </div>
      <Sheet open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? (draft.parentId !== undefined ? 'Edit fund' : 'Edit account') : draft?.parentId !== undefined ? 'New fund' : 'New account'}>
        {draft && accounts && categories && (
          <AccountForm
            key={`${draft.id ?? 'new'}-${draft.parentId ?? ''}`}
            draft={draft}
            accounts={accounts}
            categories={categories}
            currency={currency}
            order={nextOrder(accounts)}
            onAddFund={(bank) => setDraft({ name: `${bank.name} `, icon: '💰', parentId: bank.id })}
            onClose={() => setDraft(null)}
          />
        )}
      </Sheet>
    </>
  )
}

/** "-1,234.50" → -123450; null if not a number. Balances can be negative (e.g. a credit card). */
function parseSigned(input: string) {
  const s = input.trim().replace(/^[−–]/, '-')
  const neg = s.startsWith('-')
  const cents = parseAmount(neg ? s.slice(1) : s)
  return cents === null ? null : neg ? -cents : cents
}

/** Every transaction in or out of an account. */
const txsOf = (id: number) => txsTouching([id])

function AccountForm({ draft, accounts, categories, currency, order, onAddFund, onClose }: {
  draft: Partial<Account>
  accounts: Account[]
  categories: Category[]
  currency: string
  order: number
  onAddFund: (bank: Account) => void
  onClose: () => void
}) {
  const [name, setName] = useState(draft.name ?? '')
  const [icon, setIcon] = useState(draft.icon ?? '🏦')
  const [categoryId, setCategoryId] = useState<number | undefined>(draft.categoryId)
  /** Follows the name until the switch is used. */
  const [guiltFree, setGuiltFree] = useState<boolean | undefined>(draft.guiltFree)
  const [card, setCard] = useState(!!draft.card)
  const [onHome, setOnHome] = useState(draft.onHome !== false)
  const [limit, setLimit] = useState(draft.limit ? centsToInput(draft.limit) : '')
  /** The fund that keeps money for this card: its id, or "new-<bank id>" to make one. */
  const [cutoff, setCutoff] = useState(draft.cutoff)
  /** A fund chosen for this card's bill that also pays for a category: the card gets its own fund in that bank instead. */
  const sharedHolder = draft.id && !payFundOf(accounts, draft.id) ? accounts.find((a) => a.holdsFor === draft.id && !a.archived) : undefined
  const [holder, setHolder] = useState(() => (sharedHolder ? `new-${sharedHolder.parentId}` : String((draft.id && payFundOf(accounts, draft.id)?.id) || '')))
  const [error, setError] = useState('')

  const isFund = draft.parentId !== undefined
  const bank = isFund ? accounts.find((a) => a.id === draft.parentId) : undefined
  const funds = draft.id ? accounts.filter((a) => a.parentId === draft.id) : []
  const hasFunds = funds.length > 0
  // The first fund in a bank takes over the bank's money and history (a bank with funds keeps all its money in them).
  const firstFund = isFund && !draft.id && !!bank && !accounts.some((a) => a.parentId === bank.id)
  const source = draft.id ?? (firstFund ? bank!.id : undefined)

  const txs = useLiveQuery(async () => (source !== undefined ? txsOf(source) : []), [source])
  const used = draft.id ? (txs?.length ?? 0) : 0
  // Effect of all transactions so far, for the current balance.
  const movement = source !== undefined && txs ? (computeBalances([{ id: source, name: '', icon: '' }], txs).get(source) ?? 0) : 0
  const opening = draft.id ? draft.openingBalance : firstFund ? bank!.openingBalance : undefined
  /** Added to a trip's fund from outside the app: part of the opening balance, but not what it started with. */
  const external = externalIn((firstFund ? bank : draft) ?? {})
  const start = opening === undefined ? undefined : opening - external
  const [balance, setBalance] = useState<string | null>(null)
  const balanceInput = balance ?? (start === undefined ? '' : String(start / 100))
  /** What it holds now, following what's typed as the start balance. */
  const current = (parseSigned(balanceInput) ?? 0) + external + movement

  const fundTotal = useLiveQuery(async () => {
    if (!hasFunds) return 0
    const all = await Promise.all(funds.map(async (f) => (computeBalances([f], await txsOf(f.id)).get(f.id) ?? 0)))
    return all.reduce((s, v) => s + v, 0)
  }, [hasFunds, funds.map((f) => f.id).join()])

  const linkedTo = (c: Category) => accounts.find((a) => a.parentId !== undefined && a.categoryId === c.id && a.id !== draft.id && !a.archived)

  const save = async () => {
    if (!name.trim()) return setError('Give it a name.')
    let openingBalance: number | undefined
    if (!hasFunds && balanceInput.trim()) {
      const cents = parseSigned(balanceInput)
      if (cents === null) return setError('Enter the balance as a number, e.g. 1250.00 or -300.')
      openingBalance = cents + external
    } else openingBalance = hasFunds ? undefined : external || undefined
    const isCard = card && !isFund && !hasFunds
    const limitCents = isCard && limit.trim() ? parseAmount(limit) : undefined
    if (limitCents === null) return setError('Enter the card limit as a number, e.g. 15000.')
    const data: Partial<Account> = { name: name.trim(), icon: icon.trim() || '🏦', openingBalance }
    if (isFund) data.categoryId = categoryId
    else if (isCard || draft.card) Object.assign(data, { card: isCard || undefined, limit: limitCents || undefined, cutoff: isCard ? cutoff : undefined, onHome: isCard && !onHome ? false : undefined, categoryId: isCard ? billId : undefined })
    /** Points the chosen fund at this card, making it first if asked to. */
    const saveHolder = async (cardId: number) => {
      const chosen = isCard ? holder : ''
      for (const a of accounts) if (a.holdsFor === cardId && String(a.id) !== chosen) await db.accounts.update(a.id, { holdsFor: undefined })
      if (chosen.startsWith('new-'))
        await db.accounts.add({ name: `${name.trim()} payment`.slice(0, 30), icon: '💳', parentId: Number(chosen.slice(4)), openingBalance: 0, order: order + 1, holdsFor: cardId } as Account)
      else if (chosen) await db.accounts.update(Number(chosen), { holdsFor: cardId })
    }
    if (guiltFree !== undefined) data.guiltFree = guiltFree

    await db.transaction('rw', db.accounts, db.transactions, db.recurring, db.trips, async () => {
      // One fund per category: linking here unlinks any other fund.
      if (isFund && categoryId !== undefined)
        for (const a of accounts) if (a.id !== draft.id && a.parentId !== undefined && a.categoryId === categoryId) await db.accounts.update(a.id, { categoryId: undefined })
      if (draft.id) {
        await db.accounts.update(draft.id, data)
        await saveHolder(draft.id)
        return
      }
      const id = (await db.accounts.add({ ...(data as Account), ...(isFund ? { parentId: draft.parentId } : {}), order })) as number
      await saveHolder(id)
      if (firstFund) {
        // Move the bank's money and history into its first fund.
        const b = bank!.id
        await db.transactions.where('accountId').equals(b).modify({ accountId: id })
        await db.transactions.where('toAccountId').equals(b).modify({ toAccountId: id })
        await db.transactions.filter((t) => t.asideFrom === b).modify({ asideFrom: id })
        await db.transactions.filter((t) => t.owedBy === b).modify({ owedBy: id })
        await db.transactions.filter((t) => t.paybackFor === b).modify({ paybackFor: id })
        await db.recurring.filter((r) => r.asideFrom === b).modify({ asideFrom: id })
        await db.recurring.filter((r) => r.accountId === b).modify({ accountId: id })
        await db.recurring.filter((r) => r.toAccountId === b).modify({ toAccountId: id })
        await db.trips.filter((t) => t.fundId === b).modify({ fundId: id })
        await db.accounts.update(b, { openingBalance: undefined })
      }
    })
    onClose()
  }

  const remove = async () => {
    if (!draft.id) return
    if (draft.archived || used > 0 || hasFunds) await db.accounts.update(draft.id, { archived: !draft.archived })
    else {
      if (!(await ask({ title: `Delete "${draft.name}"?`, text: 'This cannot be undone.', yes: 'Delete' }))) return
      await removeRecord('accounts', draft.id)
    }
    onClose()
  }

  const expenseCats = categories.filter((c) => c.kind === 'expense' && (!c.archived || c.id === draft.categoryId))
  // A card's bill starts as the category with the card's name.
  const billId = categoryId ?? expenseCats.find((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase())?.id
  // Funds that pay for a category or another card are left out: that money is for something else.
  const holderGroups = [
    { options: [{ value: '', label: 'None' }] },
    ...grouped(accounts.filter((a) => !a.archived))
      .filter((g) => g.funds.length > 0)
      .map(({ account: b, funds: fs }) => {
        const usable = fs.filter((f) => f.categoryId === undefined && (f.holdsFor === undefined || f.holdsFor === draft.id))
        const mine = usable.some((f) => f.holdsFor !== undefined)
        const fresh = `${name.trim() || 'Card'} payment`
        return {
          title: b.name,
          options: [...usable.map((f) => ({ value: String(f.id), label: f.name, icon: f.icon })), ...(mine ? [] : [{ value: `new-${b.id}`, label: fresh, icon: '💳', note: 'New fund' }])],
        }
      }),
  ]
  const paysFor = categories.find((c) => c.id === categoryId)
  /** Pays for was changed here but not saved yet: shown in amber, with what saving will do. */
  const changed = categoryId !== draft.categoryId
  const before = categories.find((c) => c.id === draft.categoryId)
  const takenFrom = paysFor && linkedTo(paysFor)
  const changeNote = [
    draft.id ? `Changed from ${before?.name ?? 'Nothing in particular'}.` : '',
    takenFrom ? `${takenFrom.name} pays for ${paysFor.name} now. When you save, this fund takes over.` : draft.id ? 'Tap Save to keep it.' : '',
  ].filter(Boolean).join(' ')
  const amber = 'font-medium text-amber-600 dark:text-amber-400'
  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className="space-y-4">
      {bank && <p className="text-sm text-slate-500 dark:text-slate-400">A fund inside {bank.icon} {bank.name}.</p>}
      <div className="flex gap-3">
        <label className="w-20">
          <span className={label}>Icon</span>
          <input value={icon} onChange={(e) => setIcon(e.target.value)} maxLength={4} aria-label="Icon (emoji)" className={`${inputCls} text-center text-xl`} />
        </label>
        <label className="flex-1">
          <span className={label}>Name</span>
          <input autoFocus={!draft.id} value={name} onChange={(e) => { setName(e.target.value); setError('') }} maxLength={30} placeholder={isFund ? 'e.g. BPI Auto' : 'e.g. BPI'} className={inputCls} />
        </label>
      </div>

      {isFund && (
        <div>
          <span className={label}>Pays for</span>
          <Picker
            title="Pays for"
            value={categoryId === undefined ? '' : String(categoryId)}
            onChange={(v) => setCategoryId(v ? Number(v) : undefined)}
            valueClassName={changed && changeNote ? amber : ''}
            groups={[
              { options: [{ value: '', label: 'Nothing in particular' }] },
              ...categoryGroups(expenseCats, {
                // A main category itself only while this fund is still linked to it.
                all: (c) => c.id === draft.categoryId,
                extra: (c) => {
                  const other = linkedTo(c)
                  return other ? { note: `Paid from ${other.name}` } : {}
                },
              }),
            ]}
          />
          {changed && changeNote ? (
            <span role="status" className={`mt-1.5 block text-sm ${amber}`}>{changeNote}</span>
          ) : (
            <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">What's in the fund is what's left to spend.</span>
          )}
        </div>
      )}

      {hasFunds ? (
        <div className="rounded-xl bg-slate-100 p-3 text-sm dark:bg-slate-800">
          <p>
            Balance: <b className="tabular-nums">{formatMoney(fundTotal ?? 0, currency)}</b>, the total of its {funds.length} {funds.length === 1 ? 'fund' : 'funds'}.
          </p>
          <p className="mt-1 text-slate-500 dark:text-slate-400">To move money between funds, add a Transfer.</p>
        </div>
      ) : (
        <div>
        <label className="block">
          <span className={label}>Start balance</span>
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-slate-500">{currencySymbol(currency)}</span>
            <input
              inputMode="decimal"
              value={balanceInput}
              onChange={(e) => { setBalance(e.target.value); setError('') }}
              placeholder={isFund ? 'What this fund started with' : 'What it started with'}
              className={`${inputCls} pl-10 tabular-nums`}
            />
          </div>
          <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
            {firstFund
              ? `${bank!.name}'s money and history move into this first fund.`
              : card
                ? 'What you owed at the start, with a minus sign (-250), or 0.'
                : 'What it had before the transactions here.'}
          </span>
        </label>
        {source !== undefined && txs && (
          <div className="mt-3 space-y-1.5 rounded-xl bg-slate-100 p-3 text-sm tabular-nums dark:bg-slate-800">
            {external !== 0 && <p className="flex justify-between gap-3 text-slate-500 dark:text-slate-400"><span>External fund</span><span>{formatMoney(external, currency, 'exceptZero')}</span></p>}
            <p className="flex justify-between gap-3 text-slate-500 dark:text-slate-400"><span>Transactions</span><span>{formatMoney(movement, currency, 'exceptZero')}</span></p>
            <p className="flex justify-between gap-3 font-semibold"><span>Current balance</span><span className={current < 0 ? 'text-rose-600 dark:text-rose-400' : ''}>{formatMoney(current, currency)}</span></p>
          </div>
        )}
        </div>
      )}

      {!hasFunds && !isFund && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">Credit card</span>
          <Switch label="Credit card" on={card} onChange={setCard} />
        </div>
      )}
      {!hasFunds && !isFund && card && (
        <div className="space-y-4 rounded-xl p-3 ring-1 ring-slate-200 dark:ring-white/10">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">Show on Home</span>
            <Switch label="Show on Home" on={onHome} onChange={setOnHome} />
          </div>
          <FieldRow label="Card limit">
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-slate-500">{currencySymbol(currency)}</span>
              <input inputMode="decimal" aria-label="Card limit" value={limit} onChange={(e) => { setLimit(e.target.value); setError('') }} placeholder="Optional" className={`${inputCls} pl-10 tabular-nums`} />
            </div>
          </FieldRow>
          <FieldRow label="Cut-off day">
            <DayPicker title="Cut-off day" value={cutoff} onChange={setCutoff} none="No cut-off day" />
          </FieldRow>
          <FieldRow label="Bill">
            <Picker title="Bill" value={billId === undefined ? '' : String(billId)} onChange={(v) => setCategoryId(Number(v))} groups={categoryGroups(expenseCats)} />
          </FieldRow>
          <FieldRow label="Set aside in">
            <Picker title="Set aside in" value={holder} onChange={setHolder} groups={holderGroups} />
          </FieldRow>
          {sharedHolder && holder.startsWith('new-') && (
            <p role="status" className={`text-sm ${amber}`}>{sharedHolder.name} already pays for {categories.find((c) => c.id === sharedHolder.categoryId)?.name ?? 'something else'}, so {name.trim() || 'the card'} gets its own fund. Tap Save.</p>
          )}
        </div>
      )}

      {!hasFunds && !(card && !isFund) && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">Guilt-free money</span>
          <Switch label="Guilt-free money" on={isGuiltFree({ name, guiltFree })} onChange={setGuiltFree} />
        </div>
      )}

      {error && <p className="text-sm text-rose-600">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {draft.id && (
          <button type="button" onClick={remove} className={draft.archived ? btnSecondary : btnDanger}>
            {draft.archived ? 'Unhide' : used > 0 || hasFunds ? 'Hide' : 'Delete'}
          </button>
        )}
        {draft.id && !isFund && !card && !draft.archived && (
          <button type="button" onClick={() => onAddFund(draft as Account)} className={btnSecondary}>
            <Plus size={16} /> Add fund
          </button>
        )}
        <button type="submit" className={`${btnPrimary} flex-1`}>Save</button>
      </div>
    </form>
  )
}
