import { useRememberedSet } from '../lib/remember'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { useBalances } from '../lib/hooks'
import { grouped } from '../lib/funds'
import { formatMoney } from '../lib/money'
import { cardUse } from '../lib/cards'
import { navigate } from '../lib/router'
import { CardUseRows } from './CardsCard'
import { Card, SectionTitle } from './ui'

/** What's in each account right now (banks with their funds), and the total. */
export function AccountsCard({ currency }: { currency: string }) {
  const data = useBalances()
  /** Banks and cards whose details are showing (all collapsed to start). */
  const [open, setOpen] = useRememberedSet('open.accountsCard')
  if (!data) return null
  const toggle = (id: number) => setOpen((s) => {
    const n = new Set(s)
    n.has(id) ? n.delete(id) : n.add(id)
    return n
  })
  const { balances, totals } = data
  const shown = (id: number, archived?: boolean) => !archived || (totals.get(id) ?? 0) !== 0
  const groups = grouped(data.accounts)
    .filter((g) => shown(g.account.id, g.account.archived))
    .map((g) => ({ ...g, funds: g.funds.filter((f) => shown(f.id, f.archived)) }))
  if (groups.length === 0) return null
  const total = groups.reduce((s, g) => s + (totals.get(g.account.id) ?? 0), 0)
  const noneSet = data.accounts.every((a) => a.openingBalance === undefined)
  const neg = (v: number) => (v < 0 ? 'text-rose-600 dark:text-rose-400' : '')

  return (
    <div>
      <SectionTitle action={<span className={`text-sm font-semibold tabular-nums ${neg(total)}`}>Total {formatMoney(total, currency)}</span>}>Accounts</SectionTitle>
      <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
        {groups.map(({ account: a, funds }) => {
          const bal = totals.get(a.id) ?? 0
          const opens = funds.length > 0 || !!a.card
          return (
            <div key={a.id}>
              <button
                onClick={() => (opens ? toggle(a.id) : navigate(`/accounts/${a.id}`))}
                aria-expanded={opens ? open.has(a.id) : undefined}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
              >
                <span className="text-xl">{a.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{a.name}</span>
                  {funds.length > 0 && <span className="block text-xs text-slate-500 dark:text-slate-400">{funds.length} {funds.length === 1 ? 'fund' : 'funds'}</span>}
                </span>
                <span className={`shrink-0 font-semibold tabular-nums ${neg(bal)}`}>{formatMoney(bal, currency)}</span>
                {opens ? (
                  <ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform ${open.has(a.id) ? 'rotate-180' : ''}`} />
                ) : (
                  <ChevronRight size={16} className="shrink-0 text-slate-400" />
                )}
              </button>
              {open.has(a.id) && opens && (
                <button onClick={() => navigate(`/accounts/${a.id}`)} className="flex w-full items-center gap-3 py-2 pl-12 pr-4 text-left text-sm font-medium text-accent hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <span className="flex-1">All {a.name} activity</span>
                  <ChevronRight size={14} className="shrink-0" />
                </button>
              )}
              {open.has(a.id) && a.card && <CardUseRows {...cardUse(a, bal)} currency={currency} className="pl-12 pr-4" />}
              {open.has(a.id) && funds.map((f) => {
                const v = balances.get(f.id) ?? 0
                return (
                  <button key={f.id} onClick={() => navigate(`/accounts/${f.id}`)} className="flex w-full items-center gap-3 py-2 pl-12 pr-4 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <span>{f.icon}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-600 dark:text-slate-300">{f.name}</span>
                    <span className={`shrink-0 tabular-nums ${v < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-600 dark:text-slate-300'}`}>{formatMoney(v, currency)}</span>
                    <ChevronRight size={14} className="shrink-0 text-slate-400" />
                  </button>
                )
              })}
            </div>
          )
        })}
        {noneSet && (
          <button onClick={() => navigate('/settings/accounts')} className="w-full px-4 py-3 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800/50">
            <span className="text-slate-500 dark:text-slate-400">Balances start from zero. </span>
            <span className="font-semibold text-accent">Enter what's in each account now →</span>
          </button>
        )}
      </Card>
    </div>
  )
}
