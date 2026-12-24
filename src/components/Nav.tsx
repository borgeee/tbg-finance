import { ChartColumn, House, PhilippinePeso, Plus, ReceiptText, Settings } from 'lucide-react'
import { chooseType } from '../lib/addType'
import { startFresh } from '../lib/remember'
import { switchTab } from '../lib/router'
import { openActivity } from '../screens/Transactions'

const TABS = [
  { path: '/', label: 'Home', Icon: House },
  { path: '/transactions', label: 'Activity', Icon: ReceiptText },
  { path: '/insights', label: 'Insights', Icon: ChartColumn },
  { path: '/budgets', label: 'Budgets', Icon: PhilippinePeso },
  { path: '/settings', label: 'Settings', Icon: Settings },
]

const addCls = 'pointer-events-auto grid size-14 shrink-0 place-items-center rounded-full bg-linear-to-br from-[#6d8be0] to-primary text-white shadow-lg shadow-black/30 ring-1 ring-white/30 transition hover:brightness-110 active:scale-90'

/** The round + on screens without the menu, in the same spot. Put it last on the screen: it keeps the end of the list clear of it. */
export function FloatingAdd({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <>
      <div className="h-14" />
      <div className="bottom-menu pointer-events-none fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-lg justify-end px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
        <button aria-label={label} onClick={onClick} className={addCls}>
          <Plus size={28} />
        </button>
      </div>
    </>
  )
}

/** The menu, floating over the bottom of the page, with Add beside it. */
export function BottomNav({ route }: { route: string }) {
  return (
    <div className="bottom-menu pointer-events-none fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-lg items-center gap-2 px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
      <nav className="glass-float pointer-events-auto min-w-0 flex-1 rounded-full p-1 ring-1 ring-slate-900/10 dark:ring-white/15">
        <ul className="grid grid-cols-5">
          {TABS.map(({ path, label, Icon }) => {
            const active = route === path
            return (
              <li key={path} className="min-w-0">
                <button
                  onClick={() => {
                    startFresh()
                    if (path === '/transactions') openActivity()
                    else switchTab(path)
                  }}
                  aria-label={label}
                  aria-current={active ? 'page' : undefined}
                  className={`grid h-12 w-full place-items-center rounded-full transition-colors ${active ? 'bg-primary/15 text-accent dark:bg-white/15 dark:text-white' : 'text-slate-600 dark:text-slate-300'}`}
                >
                  <Icon size={24} strokeWidth={active ? 2.4 : 2} />
                </button>
              </li>
            )
          })}
        </ul>
      </nav>
      <button
        aria-label="Add transaction"
        onClick={chooseType}
        className={addCls}
      >
        <Plus size={28} />
      </button>
    </div>
  )
}
