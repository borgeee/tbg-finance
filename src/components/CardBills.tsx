import type { Account, Category, Transaction } from '../lib/db'
import { shortDate } from '../lib/dates'
import { cardBills } from '../lib/due'
import { formatMoney } from '../lib/money'
import { Card, SectionTitle } from './ui'

/** A card's own page: the bill to pay, and the next one building up since the cut-off. */
export function CardBills({ card, categories, txs, currency }: { card: Account; categories: Category[]; txs: Transaction[]; currency: string }) {
  const bills = cardBills(card, categories, txs)
  if (bills.length === 0) return null
  return (
    <div>
      <SectionTitle>Bills</SectionTitle>
      <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
        {bills.map((b) => {
          const late = !b.paid && !b.nothing && b.days < 0
          const soon = !b.paid && !b.nothing && !b.building && b.days >= 0 && b.days <= 7
          const status = b.building
            ? 'So far'
            : b.paid
              ? b.paidOn ? `Paid ${shortDate(b.paidOn)}` : 'Marked paid'
              : b.nothing
                ? 'Nothing to pay'
                : late
                  ? `${-b.days} ${b.days === -1 ? 'day' : 'days'} overdue`
                  : b.days === 0 ? 'Today' : b.days === 1 ? 'Tomorrow' : `In ${b.days} days`
          return (
            <div key={b.date} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="font-medium">Due {shortDate(b.date)}</p>
                <p className="text-sm text-slate-500 dark:text-slate-400">Bought {shortDate(b.from)} – {shortDate(b.to)}</p>
              </div>
              <div className="shrink-0 text-right">
                {!b.paid && <p className="font-semibold tabular-nums">{formatMoney(b.owed ?? 0, currency)}</p>}
                <p className={`text-sm ${late ? 'font-medium text-rose-600 dark:text-rose-400' : soon ? 'font-medium text-amber-600 dark:text-amber-400' : b.paid ? 'font-medium text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>{status}</p>
              </div>
            </div>
          )
        })}
      </Card>
    </div>
  )
}
