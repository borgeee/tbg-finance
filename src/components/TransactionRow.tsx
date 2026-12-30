import type { Account, Category, EntryType } from '../lib/db'
import { dayLabel } from '../lib/dates'
import { displayAmount } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { navigate } from '../lib/router'
import { RowIcon, elsewhereCls } from './ui'

type Entry = { type: EntryType; amount: number; note: string; accountId: number; toAccountId?: number; asideFrom?: number; asideTo?: number }

export const TRANSFER_LOOK = { icon: '↔️' }

/** Icon, title, subtitle parts and amount styling shared by transactions and repeats. */
export function entryLook(e: Entry, category?: Category, account?: Account, toAccount?: Account, forAccount?: number | Set<number>) {
  const transfer = e.type === 'transfer'
  const delta = displayAmount(e, forAccount)
  // Neutral: a transfer in a plain list, or one between two funds of the bank being viewed.
  const neutral = (transfer && forAccount === undefined) || (forAccount !== undefined && delta === 0)
  const amount = neutral ? e.amount : delta
  const route = transfer ? `${account?.name ?? '?'} → ${toAccount?.name ?? '?'}` : null
  return {
    icon: transfer ? TRANSFER_LOOK.icon : (category?.icon ?? '❔'),
    title: e.note || (transfer ? 'Transfer' : (category?.name ?? 'Uncategorised')),
    /** Category (when the note is the title) and account, or "From → To" for transfers. */
    detail: transfer ? route : [e.note ? category?.name : null, account?.name].filter(Boolean).join(' · '),
    amount,
    amountClass:
      neutral
        ? 'text-accent'
        : amount > 0
          ? 'text-positive'
          : '',
    signDisplay: (neutral ? 'auto' : 'always') as 'auto' | 'always',
  }
}

export function TransactionRow({ tx, category, account, toAccount, currency, showDate, forAccount, balanceAfter, detail, description, icon = true, elsewhere, hidden, onClick, viewOnly }: {
  tx: Entry & { id: number; date: string }
  category?: Category
  account?: Account
  toAccount?: Account
  currency: string
  showDate?: boolean
  /** Viewing one account's activity: transfers show as + or − for that account. */
  forAccount?: number | Set<number>
  /** Running balance after this transaction (account activity view). */
  balanceAfter?: number
  /** Shown under the title instead of the usual category and account. */
  detail?: string
  /** More about it, below that. */
  description?: string
  /** Off in a list under its category, which already shows it. */
  icon?: boolean
  /** On a trip, but not paid from the trip's account: its title is highlighted. */
  elsewhere?: boolean
  /** Its amount is hidden and left out of the total. */
  hidden?: boolean
  /** Instead of opening it on its own screen. */
  onClick?: () => void
  /** Can't be tapped, e.g. on a trip that's over. */
  viewOnly?: boolean
}) {
  const look = entryLook(tx, category, account, toAccount, forAccount)
  const meta = [detail ?? look.detail, showDate ? dayLabel(tx.date) : null].filter(Boolean).join(' · ')
  return (
    <button
      disabled={viewOnly}
      onClick={onClick ?? (() => navigate(`/edit/${tx.id}`))}
      className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
    >
      {icon && <RowIcon icon={look.icon} />}
      <div className={`min-w-0 flex-1 ${hidden ? 'opacity-50' : ''}`}>
        <p className="truncate font-medium">{elsewhere ? <span className={elsewhereCls}>{look.title}<span className="sr-only"> (not paid from the trip)</span></span> : look.title}</p>
        <p className="truncate text-sm text-slate-500 dark:text-slate-400">{meta}</p>
        {description && <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-xs text-slate-500 dark:text-slate-400">{description}</p>}
      </div>
      <span className="shrink-0 text-right">
        <span className={`block font-semibold tabular-nums ${hidden ? 'text-slate-400' : look.amountClass}`}>{hidden ? <>••••<span className="sr-only">Hidden</span></> : formatMoney(look.amount, currency, look.signDisplay)}</span>
        {balanceAfter !== undefined && (
          <span className="block text-xs tabular-nums text-slate-500 dark:text-slate-400">{formatMoney(balanceAfter, currency)}</span>
        )}
      </span>
    </button>
  )
}
