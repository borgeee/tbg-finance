import { byId, useAccounts, useCategories } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { allOwed, unpaidLoans, useLoans } from '../lib/payBack'
import { navigate } from '../lib/router'
import { useRemembered } from '../lib/remember'
import { useCurrency } from '../lib/settings'
import { openActivity } from '../screens/Transactions'
import { Card, CategoryIcon, FoldTitle, SectionTitle } from './ui'

/** Purchases named on each row; the rest are a tap away in Activity. */
const NAMED = 3

/** Money spent from the wrong fund that hasn't been put back yet. `accountIds` keeps only what involves those accounts. */
export function PayBackCard({ accountIds }: { accountIds?: Set<number> }) {
  const currency = useCurrency()
  const accounts = useAccounts()
  const categories = useCategories()
  const txs = useLoans()
  const [open, setOpen] = useRemembered('open.payback', false)
  if (!accounts || !categories || !txs) return null
  const owed = allOwed(txs, accounts).filter((o) => !accountIds || accountIds.has(o.by.id) || accountIds.has(o.to.id))
  if (owed.length === 0) return null
  /** More than one: a dropdown with what they come to. */
  const folds = owed.length > 1
  const catMap = byId(categories)
  const unpaid = unpaidLoans(txs)
  /** Shows every payback in Activity, with the unpaid purchases' dates already open. */
  const showAll = () => openActivity('payback', unpaid.flatMap((t) => [t.date.slice(0, 7), t.date]))
  return (
    <div>
      {!folds && <SectionTitle>To pay back</SectionTitle>}
      <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
        {folds && <FoldTitle title="To pay back" count={owed.length} end={formatMoney(owed.reduce((s, o) => s + o.amount, 0), currency)} open={open} onToggle={() => setOpen((o) => !o)} />}
        {(!folds || open) && owed.map((o) => {
          const bought = unpaid.filter((t) => t.owedBy === o.by.id && t.accountId === o.to.id)
          return (
            <div key={`${o.by.id}-${o.to.id}`} className="flex items-center gap-3 pr-4">
              <button onClick={showAll} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left">
                <CategoryIcon icon={o.to.icon} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{o.to.name}</span>
                  <span className="block truncate text-sm font-medium tabular-nums text-amber-600 dark:text-amber-400">{formatMoney(o.amount, currency)}</span>
                  {bought.slice(0, NAMED).map((t) => (
                    <span key={t.id} className="block truncate text-sm text-slate-500 dark:text-slate-400">{[catMap.get(t.categoryId)?.name, t.note].filter(Boolean).join(' · ')}</span>
                  ))}
                  {bought.length > NAMED && <span className="block text-sm text-slate-500 dark:text-slate-400">+{bought.length - NAMED} more</span>}
                </span>
              </button>
              <button
                onClick={() => navigate(`/add/payback/${o.by.id}/${o.to.id}/${o.amount}`)}
                aria-label={`Pay back ${o.to.name}`}
                className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold text-accent ring-1 ring-accent/40 hover:bg-soft"
              >
                Pay back
              </button>
            </div>
          )
        })}
      </Card>
    </div>
  )
}
