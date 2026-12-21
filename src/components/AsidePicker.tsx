import type { Account } from '../lib/db'
import { useBalances } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { navigate } from '../lib/router'
import { FieldRow, Picker, accountGroups } from './Picker'

/** For a card purchase: which money is set aside to pay the card for it. */
export function AsidePicker({ accounts, options, payFund, value, onChange, currency }: {
  accounts: Account[]
  options: Account[]
  payFund?: Account
  value?: number
  onChange: (id: number | null) => void
  currency: string
}) {
  const balances = useBalances()?.balances
  if (!payFund)
    return (
      <div>
        <FieldRow label="Set aside from">
          <button type="button" onClick={() => navigate('/settings/accounts')} className="w-full text-right text-sm font-semibold text-accent">Set up in Accounts</button>
        </FieldRow>
        <p className="mt-1.5 text-right text-xs text-slate-500 dark:text-slate-400">This card needs its own fund for the bill first.</p>
      </div>
    )
  const from = accounts.find((a) => a.id === value)
  const bank = (a: Account) => accounts.find((x) => x.id === (a.parentId ?? a.id))
  const elsewhere = from && bank(from)?.id !== bank(payFund)?.id
  return (
    <div>
      <FieldRow label="Set aside from">
        <Picker
          title="Set aside from"
          value={value === undefined ? '' : String(value)}
          onChange={(v) => onChange(v ? Number(v) : null)}
          groups={[
            { options: [{ value: '', label: 'None' }] },
            ...accountGroups(accounts, { allowed: new Set(options.map((a) => a.id)), extra: (a) => ({ end: balances && formatMoney(balances.get(a.id) ?? 0, currency) }) }),
          ]}
        />
      </FieldRow>
      {elsewhere && (
        <p className="mt-1.5 text-right text-xs text-slate-500 dark:text-slate-400">
          Also move it from {bank(from)?.name} to {bank(payFund)?.name} in your bank app.
        </p>
      )}
    </div>
  )
}
