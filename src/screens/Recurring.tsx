import { ask } from '../lib/ask'
import { withFullNames } from '../lib/categories'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Card, CategoryIcon, EmptyState, Header, SectionTitle, Sheet, btnDanger, btnPrimary, btnSecondary, inputCls } from '../components/ui'
import { db, type Frequency, type Recurring, removeRecord } from '../lib/db'
import { shortDate, today } from '../lib/dates'
import { byId, useAccounts, useCategories } from '../lib/hooks'
import { centsToInput, currencySymbol, formatMoney, parseAmount } from '../lib/money'
import { FREQUENCY_LABEL, firstOnOrAfter, runRecurring } from '../lib/recurring'
import { navigate } from '../lib/router'
import { entryLook } from '../components/TransactionRow'
import { Picker } from '../components/Picker'
import { useCurrency } from '../lib/settings'

export default function RecurringScreen() {
  const currency = useCurrency()
  const rules = useLiveQuery(() => db.recurring.orderBy('nextDate').toArray(), [])
  const categories = useCategories()
  const accounts = useAccounts()
  const [editing, setEditing] = useState<Recurring | null>(null)
  if (!rules || !categories || !accounts) return <Header title="Recurring" back="/settings" />

  const catMap = byId(withFullNames(categories))
  const accMap = byId(accounts)
  const active = rules.filter((r) => r.active)
  const paused = rules.filter((r) => !r.active)
  const monthlyCost = active
    .filter((r) => r.type === 'expense')
    .reduce((s, r) => s + (r.frequency === 'weekly' ? (r.amount * 52) / 12 : r.frequency === 'yearly' ? r.amount / 12 : r.amount), 0)

  const list = (items: Recurring[]) => (
    <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
      {items.map((r) => {
        const look = entryLook(r, catMap.get(r.categoryId), accMap.get(r.accountId), r.toAccountId !== undefined ? accMap.get(r.toAccountId) : undefined)
        return (
          <button key={r.id} onClick={() => setEditing(r)} className={`flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 ${r.active ? '' : 'opacity-60'}`}>
            <CategoryIcon icon={look.icon} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{look.title}</p>
              <p className="truncate text-sm text-slate-500 dark:text-slate-400">
                {FREQUENCY_LABEL[r.frequency]} · {r.active ? `next ${shortDate(r.nextDate)}` : 'paused'} · {r.type === 'transfer' ? look.detail : accMap.get(r.accountId)?.name}
              </p>
            </div>
            <span className={`shrink-0 font-semibold tabular-nums ${look.amountClass}`}>{formatMoney(look.amount, currency, look.signDisplay)}</span>
          </button>
        )
      })}
    </Card>
  )

  return (
    <>
      <Header title="Recurring" back="/settings" />
      <div className="space-y-5 px-4">
        <p className="px-1 text-sm text-slate-500 dark:text-slate-400">
          Bills, subscriptions, income and transfers between your accounts that repeat. They're added to your transactions automatically when they're due.
          To create one, add a transaction and choose <b>Repeat</b>.
        </p>
        {rules.length === 0 ? (
          <Card>
            <EmptyState icon="🔁" title="No recurring transactions" text="Rent, subscriptions or your salary are good candidates." action={<button className={btnPrimary} onClick={() => navigate('/add')}>Add transaction</button>} />
          </Card>
        ) : (
          <>
            {monthlyCost > 0 && (
              <Card className="flex items-baseline justify-between p-4">
                <span className="text-sm text-slate-500 dark:text-slate-400">Recurring spending per month</span>
                <span className="font-semibold tabular-nums">{formatMoney(Math.round(monthlyCost), currency)}</span>
              </Card>
            )}
            {active.length > 0 && <div><SectionTitle>Active</SectionTitle>{list(active)}</div>}
            {paused.length > 0 && <div><SectionTitle>Paused</SectionTitle>{list(paused)}</div>}
          </>
        )}
      </div>
      <Sheet open={!!editing} onClose={() => setEditing(null)} title="Edit recurring">
        {editing && <RuleForm key={editing.id} rule={editing} currency={currency} onClose={() => setEditing(null)} />}
      </Sheet>
    </>
  )
}

function RuleForm({ rule, currency, onClose }: { rule: Recurring; currency: string; onClose: () => void }) {
  const [amount, setAmount] = useState(centsToInput(rule.amount))
  const [note, setNote] = useState(rule.note)
  const [frequency, setFrequency] = useState<Frequency>(rule.frequency)
  const [error, setError] = useState('')

  const save = async () => {
    const cents = parseAmount(amount)
    if (!cents || cents <= 0) return setError('Enter an amount greater than zero.')
    const changes: Partial<Recurring> = { amount: cents, note: note.trim(), frequency }
    // Re-plan the schedule if the frequency changed, without backfilling the past.
    if (frequency !== rule.frequency) changes.nextDate = firstOnOrAfter({ startDate: rule.startDate, frequency }, rule.nextDate)
    await db.recurring.update(rule.id, changes)
    onClose()
  }

  const togglePause = async () => {
    if (rule.active) await db.recurring.update(rule.id, { active: false })
    else {
      // Resume from today: skipped occurrences while paused are not created.
      await db.recurring.update(rule.id, { active: true, nextDate: firstOnOrAfter(rule, today()) })
      await runRecurring()
    }
    onClose()
  }

  const remove = async () => {
    if (!(await ask({ title: 'Delete this recurring rule?', text: 'Transactions it already created are kept. This cannot be undone.', yes: 'Delete' }))) return
    await removeRecord('recurring', rule.id)
    onClose()
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className="space-y-4">
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Amount</span>
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-slate-500">{currencySymbol(currency)}</span>
          <input inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setError('') }} className={`${inputCls} pl-10 tabular-nums`} />
        </div>
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Note</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} className={inputCls} />
      </label>
      <div>
        <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Repeats</span>
        <Picker title="Repeats" value={frequency} onChange={(v) => setFrequency(v as Frequency)} groups={[{ options: (Object.keys(FREQUENCY_LABEL) as Frequency[]).map((f) => ({ value: f, label: FREQUENCY_LABEL[f] })) }]} />
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">Only changes future ones. Started {shortDate(rule.startDate)}.</p>
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={remove} className={btnDanger}>Delete</button>
        <button type="button" onClick={togglePause} className={btnSecondary}>{rule.active ? 'Pause' : 'Resume'}</button>
        <button type="submit" className={`${btnPrimary} flex-1`}>Save</button>
      </div>
    </form>
  )
}
