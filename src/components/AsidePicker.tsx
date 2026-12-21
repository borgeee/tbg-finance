import type { Account } from '../lib/db'
import { grouped } from '../lib/funds'
import { useBalances } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { navigate } from '../lib/router'
import { inputCls } from './ui'

/** For a card purchase: which money is set aside to pay the card for it. */
export function AsidePicker({ accounts, options, card, payFund, value, onChange, currency }: {
  accounts: Account[]
  options: Account[]
  card: Account
  payFund?: Account
  value?: number
  onChange: (id: number | null) => void
  currency: string
}) {
  const balances = useBalances()?.balances
  const hint = 'mt-1.5 text-xs text-slate-500 dark:text-slate-400'
  if (!payFund)
    return (
      <p className={hint}>
        To set money aside for {card.name} purchases, choose where to keep it in{' '}
        <button type="button" onClick={() => navigate('/settings/accounts')} className="font-semibold text-accent">Accounts › {card.name}</button>.
      </p>
    )
  const allowed = new Set(options.map((a) => a.id))
  const from = accounts.find((a) => a.id === value)
  const bank = (a: Account) => accounts.find((x) => x.id === (a.parentId ?? a.id))
  const label = (a: Account) => `${a.icon} ${a.name}${balances ? ` (${formatMoney(balances.get(a.id) ?? 0, currency)})` : ''}`
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-medium text-slate-600 dark:text-slate-300">Set aside from</span>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)} className={inputCls}>
        <option value="">None</option>
        {grouped(accounts).map(({ account: a, funds }) => {
          const inside = funds.filter((f) => allowed.has(f.id))
          if (inside.length)
            return (
              <optgroup key={a.id} label={a.name}>
                {inside.map((f) => <option key={f.id} value={f.id}>{label(f)}</option>)}
              </optgroup>
            )
          return allowed.has(a.id) && funds.length === 0 ? <option key={a.id} value={a.id}>{label(a)}</option> : null
        })}
      </select>
      <span className={`block ${hint}`}>
        {!from
          ? `Nothing is set aside, so remember to keep money for the ${card.name} bill.`
          : bank(from)?.id === bank(payFund)?.id
            ? `Moves to ${payFund.name}, ready for the bill.`
            : `Moves to ${payFund.name} here. Transfer it from ${bank(from)?.name} to ${bank(payFund)?.name} in your bank app too.`}
      </span>
    </label>
  )
}
