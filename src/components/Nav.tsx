import { ChartColumn, House, PiggyBank, Plus, ReceiptText, Settings } from 'lucide-react'
import { navigate, switchTab } from '../lib/router'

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
        className="fixed bottom-[calc(env(safe-area-inset-bottom)+5rem)] right-[max(1rem,calc(50vw-15rem))] z-30 grid size-14 place-items-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-900/25 hover:bg-emerald-700 active:scale-95"
      >
        <Plus size={28} />
      </button>
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {TABS.map(({ path, label, Icon }) => {
            const active = route === path
            return (
              <li key={path}>
                <button
                  onClick={() => switchTab(path)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex w-full flex-col items-center gap-0.5 py-2.5 text-xs font-medium ${active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}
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
