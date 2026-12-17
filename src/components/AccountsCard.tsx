import { ChevronRight } from 'lucide-react'
import { useBalances } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { navigate } from '../lib/router'
import { Card, SectionTitle } from './ui'

/** Home: what's in each account right now, and the total. */
export function AccountsCard({ currency }: { currency: string }) {
  const data = useBalances()
  if (!data) return null
  const list = data.accounts.filter((a) => !a.archived || (data.balances.get(a.id) ?? 0) !== 0)
  if (list.length === 0) return null
  const total = list.reduce((s, a) => s + (data.balances.get(a.id) ?? 0), 0)
  const noneSet = list.every((a) => a.openingBalance === undefined)
  const neg = (v: number) => (v < 0 ? 'text-rose-600 dark:text-rose-400' : '')

  return (
    <div>
      <SectionTitle action={<span className={`text-sm font-semibold tabular-nums ${neg(total)}`}>Total {formatMoney(total, currency)}</span>}>Accounts</SectionTitle>
      <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
        {list.map((a) => {
          const bal = data.balances.get(a.id) ?? 0
          return (
            <button key={a.id} onClick={() => navigate(`/accounts/${a.id}`)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
              <span className="text-xl">{a.icon}</span>
              <span className="min-w-0 flex-1 truncate font-medium">{a.name}</span>
              <span className={`shrink-0 font-semibold tabular-nums ${neg(bal)}`}>{formatMoney(bal, currency)}</span>
              <ChevronRight size={16} className="shrink-0 text-slate-400" />
            </button>
          )
        })}
        {noneSet && (
          <button onClick={() => navigate('/settings/accounts')} className="w-full px-4 py-3 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800/50">
            <span className="text-slate-500 dark:text-slate-400">Balances start from zero. </span>
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">Enter what's in each account now →</span>
          </button>
        )}
      </Card>
    </div>
  )
}
