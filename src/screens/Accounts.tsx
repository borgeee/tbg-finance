import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Plus } from 'lucide-react'
import { Card, Header, Sheet, btnDanger, btnPrimary, btnSecondary, inputCls } from '../components/ui'
import { db, type Account, removeRecord } from '../lib/db'
import { computeBalances, useAccounts, useBalances } from '../lib/hooks'
import { currencySymbol, formatMoney, parseAmount } from '../lib/money'
import { useCurrency } from '../lib/settings'
import { SortableList } from '../components/SortableList'
import { nextOrder, reorderAccounts } from '../lib/reorder'

export default function Accounts() {
  const accounts = useAccounts()
  const balances = useBalances()?.balances
  const currency = useCurrency()
  const [draft, setDraft] = useState<Partial<Account> | null>(null)
  return (
    <>
      <Header
        title="Accounts"
        back="/settings"
        right={
          <button aria-label="Add account" onClick={() => setDraft({ name: '', icon: '👛' })} className="rounded-full p-2 text-accent hover:bg-soft">
            <Plus size={22} />
          </button>
        }
      />
      <div className="space-y-3 px-4">
        <p className="px-1 text-sm text-slate-500 dark:text-slate-400">Your banks, cash and cards. Enter each one's current balance and the app keeps it up to date as you add income, spending and transfers. Drag the handle on the right to rearrange.</p>
        <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
          <SortableList items={accounts ?? []} onReorder={reorderAccounts} label={(a) => a.name}>
          {(a) => (
            <button onClick={() => setDraft(a)} className={`flex w-full items-center gap-3 py-3.5 pl-4 pr-1 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 ${a.archived ? 'opacity-50' : ''}`}>
              <span className="text-xl">{a.icon}</span>
              <span className="flex-1 font-medium">{a.name}</span>
              {a.archived && <span className="text-xs text-slate-500">Hidden</span>}
              {balances && (
                <span className={`shrink-0 text-sm tabular-nums ${(balances.get(a.id) ?? 0) < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}`}>
                  {a.openingBalance === undefined && !balances.get(a.id) ? 'No balance set' : formatMoney(balances.get(a.id) ?? 0, currency)}
                </span>
              )}
            </button>
          )}
          </SortableList>
        </Card>
      </div>
      <Sheet open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'Edit account' : 'New account'}>
        {draft && <AccountForm key={draft.id ?? 'new'} draft={draft} currency={currency} order={nextOrder(accounts)} onClose={() => setDraft(null)} />}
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

function AccountForm({ draft, currency, order, onClose }: { draft: Partial<Account>; currency: string; order: number; onClose: () => void }) {
  const [name, setName] = useState(draft.name ?? '')
  const [icon, setIcon] = useState(draft.icon ?? '👛')
  const [error, setError] = useState('')
  const txs = useLiveQuery(
    async () => (draft.id ? [...(await db.transactions.where('accountId').equals(draft.id).toArray()), ...(await db.transactions.where('toAccountId').equals(draft.id).toArray())] : []),
    [draft.id],
  )
  const used = txs?.length ?? 0
  // Effect of all transactions so far, so "current balance" can be turned into a starting balance.
  const movement = draft.id && txs ? computeBalances([{ id: draft.id, name: '', icon: '' }], txs).get(draft.id) ?? 0 : 0
  const current = draft.openingBalance === undefined ? undefined : draft.openingBalance + movement
  const [balance, setBalance] = useState<string | null>(null)
  const balanceInput = balance ?? (current === undefined ? '' : String(current / 100))

  const save = async () => {
    if (!name.trim()) return setError('Give it a name.')
    let openingBalance = draft.openingBalance
    if (balanceInput.trim()) {
      const cents = parseSigned(balanceInput)
      if (cents === null) return setError('Enter the balance as a number, e.g. 1250.00 or -300.')
      openingBalance = cents - movement
    } else openingBalance = undefined
    const data = { name: name.trim(), icon: icon.trim() || '👛', openingBalance }
    if (draft.id) await db.accounts.update(draft.id, data)
    else await db.accounts.add({ ...data, order })
    onClose()
  }

  const remove = async () => {
    if (!draft.id) return
    if (draft.archived || used > 0) await db.accounts.update(draft.id, { archived: !draft.archived })
    else {
      if (!confirm(`Delete "${draft.name}"? This cannot be undone.`)) return
      await removeRecord('accounts', draft.id)
    }
    onClose()
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className="space-y-4">
      <div className="flex gap-3">
        <label className="w-20">
          <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Icon</span>
          <input value={icon} onChange={(e) => setIcon(e.target.value)} maxLength={4} aria-label="Icon (emoji)" className={`${inputCls} text-center text-xl`} />
        </label>
        <label className="flex-1">
          <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Name</span>
          <input autoFocus={!draft.id} value={name} onChange={(e) => { setName(e.target.value); setError('') }} maxLength={30} className={inputCls} />
        </label>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Current balance</span>
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-slate-500">{currencySymbol(currency)}</span>
          <input
            inputMode="decimal"
            value={balanceInput}
            onChange={(e) => { setBalance(e.target.value); setError('') }}
            placeholder="What your bank shows today"
            className={`${inputCls} pl-10 tabular-nums`}
          />
        </div>
        <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
          Use a minus sign for money owed, such as a credit card (-250). Transactions dated after today aren't counted yet.
        </span>
      </label>
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <div className="flex gap-2">
        {draft.id && (
          <button type="button" onClick={remove} className={draft.archived ? btnSecondary : btnDanger}>
            {draft.archived ? 'Unhide' : used > 0 ? 'Hide' : 'Delete'}
          </button>
        )}
        <button type="submit" className={`${btnPrimary} flex-1`}>Save</button>
      </div>
    </form>
  )
}
