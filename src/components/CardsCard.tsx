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

/** The same in two short lines, for under a card's name in account lists. */
export function CardUseLines({ spent, available, currency }: ReturnType<typeof cardUse> & { currency: string }) {
  const fmt = (c: number) => formatMoney(c, currency)
  return (
    <span className="mt-0.5 block text-xs tabular-nums text-slate-500 dark:text-slate-400">
      <span className="block">Spent: {fmt(spent)}</span>
      {available !== undefined && (
        <span className={`block ${available < 0 ? 'font-medium text-rose-600 dark:text-rose-400' : ''}`}>{available < 0 ? `Over limit: ${fmt(-available)}` : `Available: ${fmt(available)}`}</span>
      )}
    </span>
  )
}
