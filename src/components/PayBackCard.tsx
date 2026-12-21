import { useAccounts } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { allOwed, useLoans } from '../lib/payBack'
import { navigate } from '../lib/router'
import { useCurrency } from '../lib/settings'
import { Card, CategoryIcon, SectionTitle } from './ui'

/** Money spent from the wrong fund that hasn't been put back yet. `accountIds` keeps only what involves those accounts. */
export function PayBackCard({ accountIds }: { accountIds?: Set<number> }) {
  const currency = useCurrency()
  const accounts = useAccounts()
  const txs = useLoans()
  if (!accounts || !txs) return null
  const owed = allOwed(txs, accounts).filter((o) => !accountIds || accountIds.has(o.by.id) || accountIds.has(o.to.id))
  if (owed.length === 0) return null
  return (
    <div>
      <SectionTitle>To pay back</SectionTitle>
      <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
        {owed.map((o) => (
          <div key={`${o.by.id}-${o.to.id}`} className="flex items-center gap-3 px-4 py-3">
            <CategoryIcon icon={o.to.icon} size={36} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{o.to.name}</p>
              <p className="truncate text-sm font-medium tabular-nums text-amber-600 dark:text-amber-400">{formatMoney(o.amount, currency)}</p>
              <p className="truncate text-sm text-slate-500 dark:text-slate-400">from {o.by.name}</p>
            </div>
            <button
              onClick={() => navigate(`/add/payback/${o.by.id}/${o.to.id}/${o.amount}`)}
              aria-label={`Pay back ${o.to.name}`}
              className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold text-accent ring-1 ring-accent/40 hover:bg-soft"
            >
              Pay back
            </button>
          </div>
        ))}
      </Card>
    </div>
  )
}
