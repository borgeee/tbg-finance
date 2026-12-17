import type { Account, Category, Transaction } from '../lib/db'
import { dayLabel } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { navigate } from '../lib/router'
import { CategoryIcon } from './ui'

export function TransactionRow({ tx, category, account, currency, showDate }: {
  tx: Transaction
  category?: Category
  account?: Account
  currency: string
  showDate?: boolean
}) {
  const title = tx.note || category?.name || 'Uncategorised'
  const meta = [tx.note ? category?.name : null, account?.name, showDate ? dayLabel(tx.date) : null].filter(Boolean).join(' · ')
  const income = tx.type === 'income'
  return (
    <button
      onClick={() => navigate(`/edit/${tx.id}`)}
      className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
    >
      <CategoryIcon icon={category?.icon ?? '❔'} color={category?.color ?? '#64748b'} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{title}</p>
        <p className="truncate text-sm text-slate-500 dark:text-slate-400">{meta}</p>
      </div>
      <span className={`shrink-0 font-semibold tabular-nums ${income ? 'text-emerald-600 dark:text-emerald-400' : ''}`}>
        {formatMoney(income ? tx.amount : -tx.amount, currency, 'always')}
      </span>
    </button>
  )
}
