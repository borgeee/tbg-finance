import type { Account, Category, EntryType } from '../lib/db'
import { dayLabel } from '../lib/dates'
import { displayAmount } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { navigate } from '../lib/router'
import { CategoryIcon } from './ui'

type Entry = { type: EntryType; amount: number; note: string; accountId: number; toAccountId?: number }

export const TRANSFER_LOOK = { icon: '↔️', color: '#0ea5e9' }

/** Icon, title, subtitle parts and amount styling shared by transactions and repeats. */
export function entryLook(e: Entry, category?: Category, account?: Account, toAccount?: Account, forAccount?: number) {
  const transfer = e.type === 'transfer'
  const amount = displayAmount(e, forAccount)
  const route = transfer ? `${account?.name ?? '?'} → ${toAccount?.name ?? '?'}` : null
  return {
    icon: transfer ? TRANSFER_LOOK.icon : (category?.icon ?? '❔'),
    color: transfer ? TRANSFER_LOOK.color : (category?.color ?? '#64748b'),
    title: e.note || (transfer ? 'Transfer' : (category?.name ?? 'Uncategorised')),
    /** Category (when the note is the title) and account, or "From → To" for transfers. */
    detail: transfer ? route : [e.note ? category?.name : null, account?.name].filter(Boolean).join(' · '),
    amount,
    amountClass:
      transfer && forAccount === undefined
        ? 'text-sky-700 dark:text-sky-400'
        : amount > 0
          ? 'text-emerald-600 dark:text-emerald-400'
          : '',
    signDisplay: (transfer && forAccount === undefined ? 'auto' : 'always') as 'auto' | 'always',
  }
}

export function TransactionRow({ tx, category, account, toAccount, currency, showDate, forAccount, balanceAfter }: {
  tx: Entry & { id: number; date: string }
  category?: Category
  account?: Account
  toAccount?: Account
  currency: string
  showDate?: boolean
  /** Viewing one account's activity: transfers show as + or − for that account. */
  forAccount?: number
  /** Running balance after this transaction (account activity view). */
  balanceAfter?: number
}) {
  const look = entryLook(tx, category, account, toAccount, forAccount)
  const meta = [look.detail, showDate ? dayLabel(tx.date) : null].filter(Boolean).join(' · ')
  return (
    <button
      onClick={() => navigate(`/edit/${tx.id}`)}
      className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
    >
      <CategoryIcon icon={look.icon} color={look.color} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{look.title}</p>
        <p className="truncate text-sm text-slate-500 dark:text-slate-400">{meta}</p>
      </div>
      <span className="shrink-0 text-right">
        <span className={`block font-semibold tabular-nums ${look.amountClass}`}>{formatMoney(look.amount, currency, look.signDisplay)}</span>
        {balanceAfter !== undefined && (
          <span className="block text-xs tabular-nums text-slate-500 dark:text-slate-400">{formatMoney(balanceAfter, currency)}</span>
        )}
      </span>
    </button>
  )
}
