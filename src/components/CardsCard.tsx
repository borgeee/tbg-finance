import { cardUse } from '../lib/cards'
import { useBalances } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { navigate } from '../lib/router'
import { Card, CategoryIcon, ProgressBar, SectionTitle } from './ui'

/** Credit cards: what's been spent on each and not paid yet, and how much of the limit is left. Home leaves out cards with Show on Home off; `all` shows every card. */
export function CardsCard({ currency, all = false }: { currency: string; all?: boolean }) {
  const data = useBalances()
  const cards = data?.accounts.filter((a) => a.card && !a.archived && (all || a.onHome !== false)) ?? []
  if (!data || cards.length === 0) return null
  return (
    <div>
      <SectionTitle>{cards.length === 1 ? 'Credit card' : 'Credit cards'}</SectionTitle>
      <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
        {cards.map((a) => (
          <button key={a.id} onClick={() => navigate(`/accounts/${a.id}`)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
            <CategoryIcon icon={a.icon} size={36} />
            <span className="min-w-0 flex-1">
              <span className="mb-1.5 block truncate text-sm font-medium">{a.name}</span>
              <CardUse {...cardUse(a, data.balances.get(a.id) ?? 0)} currency={currency} />
            </span>
          </button>
        ))}
      </Card>
    </div>
  )
}

/** Spent and available, with a bar of how much of the limit is used. */
export function CardUse({ spent, limit, available, currency }: ReturnType<typeof cardUse> & { currency: string }) {
  const fmt = (c: number) => formatMoney(c, currency)
  return (
    <span className="block">
      {limit !== undefined && <ProgressBar value={spent} max={limit} />}
      <span className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-sm tabular-nums text-slate-500 dark:text-slate-400">
        <span>{fmt(spent)} spent</span>
        {available !== undefined && (
          <span className={available < 0 ? 'font-semibold text-rose-600 dark:text-rose-400' : ''}>{available < 0 ? `${fmt(-available)} over limit` : `${fmt(available)} available`}</span>
        )}
      </span>
    </span>
  )
}

/** The same as two rows, for a card's dropdown in account lists. `className` sets the side padding. */
export function CardUseRows({ spent, available, currency, className }: ReturnType<typeof cardUse> & { currency: string; className: string }) {
  const over = available !== undefined && available < 0
  const row = `flex justify-between gap-3 py-2 text-sm tabular-nums ${className}`
  return (
    <>
      <p className={`${row} text-slate-600 dark:text-slate-300`}><span>Spent</span><span>{formatMoney(spent, currency)}</span></p>
      {available !== undefined && (
        <p className={`${row} ${over ? 'font-medium text-rose-600 dark:text-rose-400' : 'text-slate-600 dark:text-slate-300'}`}>
          <span>{over ? 'Over limit' : 'Available'}</span><span>{formatMoney(Math.abs(available), currency)}</span>
        </p>
      )}
    </>
  )
}
