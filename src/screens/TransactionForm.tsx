import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Trash2 } from 'lucide-react'
import { Header, Segmented, btnPrimary, inputCls } from '../components/ui'
import { db, type Transaction, type TxType } from '../lib/db'
import { today } from '../lib/dates'
import { useAccounts, useCategories } from '../lib/hooks'
import { centsToInput, currencySymbol, parseAmount } from '../lib/money'
import { goBack, navigate } from '../lib/router'
import { useCurrency } from '../lib/settings'

export default function TransactionForm({ id }: { id?: number }) {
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
  return <Form key={id ?? 'new'} existing={existing ?? undefined} />
}

function Form({ existing }: { existing?: Transaction }) {
  const currency = useCurrency()
  const categories = useCategories()
  const accounts = useAccounts()
  const [type, setType] = useState<TxType>(existing?.type ?? 'expense')
  const [amount, setAmount] = useState(existing ? centsToInput(existing.amount) : '')
  const [categoryId, setCategoryId] = useState<number | undefined>(existing?.categoryId)
  const [accountId, setAccountId] = useState<number | undefined>(existing?.accountId)
  const [date, setDate] = useState(existing?.date ?? today())
  const [note, setNote] = useState(existing?.note ?? '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const activeAccounts = accounts?.filter((a) => !a.archived || a.id === existing?.accountId) ?? []
  useEffect(() => {
    if (accountId === undefined && activeAccounts.length) setAccountId(activeAccounts[0].id)
  }, [accountId, activeAccounts])

  const visibleCats = categories?.filter((c) => c.kind === type && (!c.archived || c.id === existing?.categoryId)) ?? []

  const changeType = (t: TxType) => {
    setType(t)
    if (categories?.find((c) => c.id === categoryId)?.kind !== t) setCategoryId(undefined)
  }

  const save = async () => {
    const cents = parseAmount(amount)
    if (!cents || cents <= 0) return setError('Enter an amount greater than zero.')
    if (!categoryId) return setError('Pick a category.')
    if (!accountId) return setError('Pick an account.')
    if (!date) return setError('Pick a date.')
    setSaving(true)
    const data = { type, amount: cents, categoryId, accountId, date, note: note.trim() }
    if (existing) await db.transactions.update(existing.id, data)
    else await db.transactions.add({ ...data, createdAt: Date.now() })
    goBack('/')
  }

  const remove = async () => {
    if (!existing || !confirm('Delete this transaction? This cannot be undone.')) return
    await db.transactions.delete(existing.id)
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
          ]}
        />

        <label className="block text-center">
          <span className="sr-only">Amount</span>
          <div className="flex items-baseline justify-center gap-1">
            <span className="text-3xl font-semibold text-slate-400">{currencySymbol(currency)}</span>
            <input
              autoFocus={!existing}
              inputMode="decimal"
              enterKeyHint="done"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value)
                setError('')
              }}
              placeholder="0.00"
              className={`w-full max-w-[14rem] bg-transparent text-center text-5xl font-bold tracking-tight tabular-nums outline-none placeholder:text-slate-300 dark:placeholder:text-slate-700 ${type === 'income' ? 'text-emerald-600 dark:text-emerald-400' : ''}`}
            />
          </div>
        </label>

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-600 dark:text-slate-300">Category</legend>
          <div className="grid grid-cols-4 gap-2">
            {visibleCats.map((c) => {
              const selected = c.id === categoryId
              return (
                <button
                  type="button"
                  key={c.id}
                  onClick={() => {
                    setCategoryId(c.id)
                    setError('')
                  }}
                  aria-pressed={selected}
                  className={`flex flex-col items-center gap-1 rounded-2xl px-1 py-2.5 text-center text-xs font-medium ring-2 transition ${selected ? 'bg-white ring-emerald-500 dark:bg-slate-900' : 'bg-white/60 ring-transparent hover:bg-white dark:bg-slate-900/60 dark:hover:bg-slate-900'}`}
                >
                  <span className="grid size-9 place-items-center rounded-full text-lg" style={{ backgroundColor: `${c.color}26` }}>
                    {c.icon}
                  </span>
                  <span className="line-clamp-2 leading-tight">{c.name}</span>
                </button>
              )
            })}
          </div>
          <button type="button" onClick={() => navigate('/settings/categories')} className="mt-2 text-sm font-medium text-emerald-600 dark:text-emerald-400">
            Edit categories
          </button>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-600 dark:text-slate-300">Account</legend>
          <div className="flex flex-wrap gap-2">
            {activeAccounts.map((a) => (
              <button
                type="button"
                key={a.id}
                onClick={() => setAccountId(a.id)}
                aria-pressed={a.id === accountId}
                className={`rounded-full px-3.5 py-2 text-sm font-medium ring-2 ${a.id === accountId ? 'bg-emerald-50 text-emerald-800 ring-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-200' : 'bg-white ring-transparent dark:bg-slate-900'}`}
              >
                {a.icon} {a.name}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-3">
          <label htmlFor="tx-date" className="text-sm font-medium text-slate-600 dark:text-slate-300">Date</label>
          <input id="tx-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          <label htmlFor="tx-note" className="text-sm font-medium text-slate-600 dark:text-slate-300">Note</label>
          <input id="tx-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Weekly shop" maxLength={80} className={inputCls} />
        </div>

        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-slate-50/95 px-4 pb-[max(env(safe-area-inset-bottom),1rem)] pt-3 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
          <div className="mx-auto max-w-[30rem]">
            {error && <p role="alert" className="mb-2 text-center text-sm font-medium text-rose-600 dark:text-rose-400">{error}</p>}
            <button type="submit" disabled={saving} className={`${btnPrimary} w-full`}>
              {existing ? 'Save changes' : `Add ${type}`}
            </button>
          </div>
        </div>
      </form>
    </>
  )
}
