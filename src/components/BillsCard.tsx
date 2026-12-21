import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ChevronDown, TriangleAlert } from 'lucide-react'
import { db } from '../lib/db'
import { shortDate } from '../lib/dates'
import { dueLabel, loadBills, previousDue, type Bill } from '../lib/due'
import { formatMoney } from '../lib/money'
import { useCurrency } from '../lib/settings'
import { useRemembered } from '../lib/remember'
import { switchTab } from '../lib/router'
import { Card, CategoryIcon, SectionTitle } from './ui'

const tone = (days: number) =>
  days < 0 ? 'font-medium text-rose-600 dark:text-rose-400' : days <= 1 ? 'font-medium text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'

/** Home's list of monthly bills: which are paid, and a warning for the ones that aren't. */
export function BillsCard() {
  const bills = useLiveQuery(loadBills, [])
  const [open, setOpen] = useRemembered('open.bills', false)
  if (!bills || bills.length === 0) return null

  const unpaid = bills.filter((b) => !b.paid && !b.nothing)
  // A card with nothing owed isn't counted.
  const counted = bills.filter((b) => !b.nothing).length
  const overdue = unpaid.filter((b) => b.days < 0).length
  // Closed, it still shows what needs paying within a week.
  const shown = open ? bills : unpaid.filter((b) => b.soon)

  return (
    <div>
      <SectionTitle action={<button onClick={() => switchTab('/budgets')} className="text-sm font-medium text-accent">Manage</button>}>Bills</SectionTitle>
      <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left">
          {unpaid.length === 0 ? (
            <Check size={20} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <TriangleAlert size={20} className={`shrink-0 ${overdue > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}`} />
          )}
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{unpaid.length === 0 ? (counted === 0 ? 'Nothing to pay' : 'All bills paid') : `${unpaid.length} not paid`}</span>
            <span className="block text-sm text-slate-500 dark:text-slate-400">
              {counted === 0 ? 'No bills to pay this time' : `${counted - unpaid.length} of ${counted} paid`}
              {overdue > 0 && <span className="font-medium text-rose-600 dark:text-rose-400"> · {overdue} overdue</span>}
            </span>
          </span>
          <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {shown.map((b) => <BillRow key={`${b.c.id}-${b.date}`} bill={b} />)}
      </Card>
    </div>
  )
}

function BillRow({ bill: b }: { bill: Bill }) {
  const currency = useCurrency()
  const setPaid = (date: string) => db.categories.update(b.c.id, { duePaid: date })
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <CategoryIcon icon={b.c.icon} size={36} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{b.c.name}</p>
        {b.nothing ? (
          <p className="truncate text-sm text-slate-500 dark:text-slate-400">Nothing to pay · due {shortDate(b.date)}</p>
        ) : b.paid ? (
          <p className="truncate text-sm text-slate-500 dark:text-slate-400">
            {b.paidOn ? `Paid ${shortDate(b.paidOn)}` : 'Marked paid'} · due {shortDate(b.date)}
          </p>
        ) : (
          <p className={`truncate text-sm ${tone(b.days)}`}>{b.owed ? `${formatMoney(b.owed, currency)} · ` : ''}{dueLabel(b)}</p>
        )}
      </div>
      {b.nothing ? null : !b.paid ? (
        <button onClick={() => setPaid(b.date)} aria-label={`Mark ${b.c.name} as paid`} className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold text-accent ring-1 ring-accent/40 hover:bg-soft">
          Paid
        </button>
      ) : b.paidOn ? (
        <Check size={20} aria-label="Paid" className="shrink-0 text-emerald-600 dark:text-emerald-400" />
      ) : (
        <button onClick={() => setPaid(previousDue(b.c.dueDay!, b.date))} aria-label={`Mark ${b.c.name} as not paid`} className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-500 hover:bg-soft dark:text-slate-400">
          Undo
        </button>
      )}
    </div>
  )
}
