import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import type { Account } from '../lib/db'
import { grouped } from '../lib/funds'
import { useBalances } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { Sheet } from './ui'

/**
 * Account chips that show only banks (and cash, cards). Tapping a bank that has funds opens a
 * popup to choose the fund; the chip then shows the fund's name.
 * `options` are the accounts money can actually go in or out of (funds, and banks without funds).
 */
export function AccountPicker({ accounts, options, value, onChange, currency }: {
  accounts: Account[]
  options: Account[]
  value?: number
  onChange: (id: number) => void
  currency: string
}) {
  const [choosing, setChoosing] = useState<Account | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const hasValue = value !== undefined
  useEffect(() => scrollToPicked(box.current), [hasValue])
  const balances = useBalances()?.balances
  const allowed = new Set(options.map((a) => a.id))
  const groups = grouped(accounts)
    .map((g) => ({ bank: g.account, funds: g.funds.filter((f) => allowed.has(f.id)), direct: allowed.has(g.account.id) && g.funds.length === 0 }))
    .filter((g) => g.direct || g.funds.length > 0)

  // Tiles look and size the same as the category tiles on the Add screen.
  const tile = (on: boolean) =>
    `relative flex flex-col items-center gap-1 rounded-2xl px-1 py-2.5 text-center text-xs font-medium ring-2 transition ${on ? 'glass-tile-on ring-accent' : 'glass-tile ring-transparent'}`
  const face = (a: Account, under?: string) => (
    <>
      <span className="grid size-9 place-items-center rounded-full bg-slate-500/15 text-lg">{a.icon}</span>
      <span className="line-clamp-2 leading-tight">{a.name}</span>
      {under && <span className="-mt-0.5 w-full truncate text-[10px] leading-tight text-slate-500 dark:text-slate-400">{under}</span>}
    </>
  )

  return (
    <>
      <div ref={box} className="relative -mx-1 grid auto-cols-[calc((100%-2rem)/4.4)] grid-flow-col gap-2 overflow-x-auto overscroll-x-contain p-1">
        {groups.map(({ bank, funds, direct }) => {
          if (direct)
            return (
              <button type="button" key={bank.id} onClick={() => onChange(bank.id)} aria-pressed={bank.id === value} className={tile(bank.id === value)}>
                {face(bank)}
              </button>
            )
          const picked = funds.find((f) => f.id === value)
          return (
            <button type="button" key={bank.id} onClick={() => setChoosing(bank)} aria-pressed={!!picked} aria-haspopup="dialog" className={tile(!!picked)}>
              {picked ? face(picked, bank.name) : face(bank)}
              <ChevronDown size={12} className="absolute right-1.5 top-1.5 text-slate-400" />
            </button>
          )
        })}
      </div>
      <Sheet open={!!choosing} onClose={() => setChoosing(null)} title={choosing ? `${choosing.icon} ${choosing.name}: choose a fund` : ''}>
        <div className="-mx-2 divide-y divide-slate-100 dark:divide-slate-800">
          {choosing &&
            groups
              .find((g) => g.bank.id === choosing.id)
              ?.funds.map((f) => {
                const v = balances?.get(f.id)
                return (
                  <button
                    type="button"
                    key={f.id}
                    onClick={() => {
                      onChange(f.id)
                      setChoosing(null)
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <span className="text-xl">{f.icon}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
                    {v !== undefined && <span className={`shrink-0 text-sm tabular-nums ${v < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}`}>{formatMoney(v, currency)}</span>}
                    <Check size={18} className={`shrink-0 text-accent ${f.id === value ? '' : 'invisible'}`} />
                  </button>
                )
              })}
        </div>
      </Sheet>
    </>
  )
}

/** Scrolls a list box so its selected item (aria-pressed) is in view, without moving the page. */
export function scrollToPicked(box: HTMLElement | null) {
  const picked = box?.querySelector<HTMLElement>('[aria-pressed="true"]')
  if (box && picked) box.scrollLeft = Math.max(0, picked.offsetLeft - box.clientWidth / 2 + picked.offsetWidth / 2)
}
