import { ChartColumn, House, PiggyBank, Plus, ReceiptText, Settings } from 'lucide-react'
import { startFresh } from '../lib/remember'
import { navigate, switchTab } from '../lib/router'
import { openActivity } from '../screens/Transactions'

const TABS = [
  { path: '/', label: 'Home', Icon: House },
  { path: '/transactions', label: 'Activity', Icon: ReceiptText },
  { path: '/insights', label: 'Insights', Icon: ChartColumn },
  { path: '/budgets', label: 'Budgets', Icon: PiggyBank },
  { path: '/settings', label: 'Settings', Icon: Settings },
]

export function BottomNav({ route }: { route: string }) {
  return (
    <>
      <button
        aria-label="Add transaction"
        onClick={() => navigate('/add')}
        className="fixed bottom-[calc(env(safe-area-inset-bottom)+5rem)] right-[max(1rem,calc(50vw-15rem))] z-30 grid size-14 place-items-center rounded-2xl bg-linear-to-br from-[#6d8be0] to-primary text-white shadow-lg shadow-primary/40 ring-1 ring-white/30 transition hover:brightness-110 active:scale-90"
      >
        <Plus size={28} />
      </button>
      <nav className="glass-bar fixed inset-x-0 bottom-0 z-30 border-t border-white/60 pb-[env(safe-area-inset-bottom)] dark:border-white/10">
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {TABS.map(({ path, label, Icon }) => {
            const active = route === path
            return (
              <li key={path}>
                <button
                  onClick={() => {
                    startFresh()
                    if (path === '/transactions') openActivity()
                    else switchTab(path)
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`flex w-full flex-col items-center gap-0.5 py-2.5 text-xs font-medium ${active ? 'text-accent' : 'text-slate-500 dark:text-slate-400'}`}
                >
                  <Icon size={22} strokeWidth={active ? 2.4 : 2} />
                  {label}
                </button>
              </li>
            )
          })}
        </ul>
      </nav>
    </>
  )
}
