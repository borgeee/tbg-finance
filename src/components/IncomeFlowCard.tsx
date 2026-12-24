import { ChevronDown } from 'lucide-react'
import type { Account, Category, Transaction } from '../lib/db'
import { byId } from '../lib/hooks'
import { incomeFlows } from '../lib/incomeFlow'
import { useRememberedSet } from '../lib/remember'
import { Card, EmptyState, RowIcon, SectionTitle } from './ui'

/** Insights: for each income category, the accounts and funds its money was transferred to. */
export function IncomeFlowCard({ txs, categories, accounts, fmt }: { txs: Transaction[]; categories: Category[]; accounts: Account[]; fmt: (cents: number) => string }) {
  const catMap = byId(categories)
  /** Income categories whose breakdown is showing (all collapsed to start). */
  const [open, setOpen] = useRememberedSet('open.incomeFlow')
  const flows = incomeFlows(txs, accounts)
  return (
    <div>
      <SectionTitle>Where funds went</SectionTitle>
      {flows.length === 0 ? (
        <Card>
          <EmptyState icon="💼" title="No income this month" text="Add income and transfer it to see where it goes." />
        </Card>
      ) : (
        <div className="space-y-3">
          {flows.map((f) => {
            const ids = f.sources.map((s) => s.categoryId)
            const isOpen = ids.some((id) => open.has(id))
            const toggle = () => setOpen((prev) => (isOpen ? new Set([...prev].filter((id) => !ids.includes(id))) : new Set([...prev, ids[0]])))
            return (
            <Card key={f.sources[0].categoryId} className="overflow-hidden">
              <button onClick={toggle} aria-expanded={isOpen} className="flex w-full items-center gap-2 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
              <ul className="min-w-0 flex-1 space-y-2">
                {f.sources.map((s) => {
                  const c = catMap.get(s.categoryId)
                  return (
                    <li key={s.categoryId} className="flex items-center gap-3">
                      <RowIcon icon={c?.icon ?? '❔'} />
                      <span className="min-w-0 flex-1 truncate font-semibold">{c?.name ?? 'Uncategorised'}</span>
                      <span className="shrink-0 font-semibold tabular-nums">{fmt(s.amount)}</span>
                    </li>
                  )
                })}
              </ul>
              <ChevronDown size={18} className={`-mr-1 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
              <ul className="space-y-3 border-t border-slate-100 px-4 py-3 dark:border-slate-800">
                {f.moved.map((m, i) => (
                  <li key={m.account?.id ?? `gone-${i}`}>
                    <Share icon={m.account?.icon ?? '❔'} name={m.account?.name ?? 'Deleted account'} amount={m.amount} of={f.income} fmt={fmt} />
                    {m.funds.length > 0 && (
                      <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300">
                        {m.funds.map((x) => (
                          <li key={x.account.id} className="flex gap-3">
                            <RowIcon icon={x.account.icon} small />
                            <span className="min-w-0 flex-1 truncate">{x.account.name}</span>
                            <span className="shrink-0 tabular-nums">{fmt(x.amount)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
                {f.spent > 0 && (
                  <li>
                    <Share icon="🧾" name="Spent directly" amount={f.spent} of={f.income} fmt={fmt} />
                  </li>
                )}
                <li className="flex justify-between gap-2 text-sm">
                  <span className="text-slate-500 dark:text-slate-400">{f.left >= 0 ? 'Not moved yet' : 'More went out than came in'}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{fmt(Math.abs(f.left))}</span>
                </li>
              </ul>
              )}
            </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Share({ icon, name, amount, of, fmt }: { icon: string; name: string; amount: number; of: number; fmt: (cents: number) => string }) {
  const pct = of > 0 ? (amount / of) * 100 : 0
  return (
    <div className="flex items-center gap-3">
      <RowIcon icon={icon} small />
      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex justify-between gap-2 text-sm">
          <span className="truncate font-medium">{name}</span>
          <span className="shrink-0 tabular-nums">
            <span className="font-semibold">{fmt(amount)}</span>
            <span className="ml-1.5 text-slate-500 dark:text-slate-400">{Math.round(pct)}%</span>
          </span>
        </div>
        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800">
          <div className="h-full rounded-[4px] bg-accent" style={{ width: `${Math.min(100, pct)}%` }} />
        </div>
      </div>
    </div>
  )
}
