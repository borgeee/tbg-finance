import { useState } from 'react'
import { monthLabel, shortMonthLabel } from '../lib/dates'
import { formatCompact, formatMoney } from '../lib/money'

export interface MonthTotals {
  month: string
  income: number
  /** Everything spent, guilt-free included, so that the net is right. */
  spent: number
}

// Validated categorical slots 1 and 2 (blue / orange), stepped separately for light and dark surfaces.
const INCOME = 'bg-[#257de0] dark:bg-[#338ced]'
const SPENT = 'bg-[#f47230] dark:bg-[#e76624]'

function niceScale(max: number, count = 3) {
  if (max <= 0) return { top: 100_00, ticks: [0, 50_00, 100_00] }
  const raw = max / count
  const p = 10 ** Math.floor(Math.log10(raw))
  const n = raw / p
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p
  const top = step * Math.ceil(max / step)
  const ticks: number[] = []
  for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v)
  return { top, ticks }
}

/** Grouped bars: income vs spending per month, one shared axis, with a readout and a table view. */
export function MonthlyChart({ data, currency }: { data: MonthTotals[]; currency: string }) {
  const [active, setActive] = useState(data.length - 1)
  const { top, ticks } = niceScale(Math.max(...data.map((d) => Math.max(d.income, d.spent))))
  const a = data[Math.min(active, data.length - 1)]
  const net = a.income - a.spent
  const fmt = (c: number) => formatMoney(c, currency)
  const H = 160
  const rows = data.map((d) => ({ month: d.month, cells: [fmt(d.income), fmt(d.spent), formatMoney(d.income - d.spent, currency, 'exceptZero')] }))
  // The table's text shrinks just enough for the longest amounts to stay on one line (a character is about 0.57em).
  const chars = 7 + [0, 1, 2].reduce((sum, i) => sum + Math.max(...rows.map((r) => r.cells[i].length)), 0)

  return (
    <div>
      <div className="mb-3 flex items-center gap-4 text-sm text-slate-600 dark:text-slate-300">
        <span className="flex items-center gap-1.5"><span className={`size-2.5 rounded-sm ${INCOME}`} />Income</span>
        <span className="flex items-center gap-1.5"><span className={`size-2.5 rounded-sm ${SPENT}`} />All spent</span>
      </div>

      <div aria-live="polite" className="mb-3 rounded-xl bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800/60">
        <span className="font-semibold">{monthLabel(a.month)}</span>
        <div className="mt-0.5 flex flex-wrap gap-x-4 tabular-nums text-slate-600 dark:text-slate-300">
          <span>Income {fmt(a.income)}</span>
          <span>All spent {fmt(a.spent)}</span>
          <span>Net {formatMoney(net, currency, 'exceptZero')}</span>
        </div>
      </div>

      <div className="flex gap-2">
        {/* y-axis labels */}
        <div className="relative w-10 shrink-0 text-right text-[11px] tabular-nums text-slate-400" style={{ height: H }}>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0" style={{ bottom: `${(t / top) * 100}%`, transform: 'translateY(50%)' }}>
              {formatCompact(t, currency)}
            </span>
          ))}
        </div>
        <div className="relative flex-1">
          {/* recessive gridlines */}
          <div className="pointer-events-none absolute inset-x-0 top-0" style={{ height: H }}>
            {ticks.map((t) => (
              <div key={t} className={`absolute inset-x-0 border-t ${t === 0 ? 'border-slate-300 dark:border-slate-600' : 'border-dashed border-slate-200 dark:border-slate-800'}`} style={{ bottom: `${(t / top) * 100}%` }} />
            ))}
          </div>
          <div className="relative flex" role="list">
            {data.map((d, i) => (
              <button
                key={d.month}
                role="listitem"
                onClick={() => setActive(i)}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                aria-label={`${monthLabel(d.month)}: income ${fmt(d.income)}, all spent ${fmt(d.spent)}`}
                className="group flex flex-1 flex-col items-center"
              >
                <div className={`flex w-full items-end justify-center gap-[2px] rounded-t-lg ${i === active ? 'bg-slate-100 dark:bg-slate-800/70' : ''}`} style={{ height: H }}>
                  <div className={`w-3 max-w-[40%] rounded-t-[4px] ${INCOME}`} style={{ height: `${(d.income / top) * 100}%` }} />
                  <div className={`w-3 max-w-[40%] rounded-t-[4px] ${SPENT}`} style={{ height: `${(d.spent / top) * 100}%` }} />
                </div>
                <span className={`mt-1.5 text-xs ${i === active ? 'font-semibold text-slate-900 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400'}`}>
                  {shortMonthLabel(d.month)}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <details className="@container mt-3 text-sm">
        <summary className="cursor-pointer font-medium text-accent">Show as table</summary>
        <table className="mt-2 w-full whitespace-nowrap tabular-nums" style={{ fontSize: `min(13px, calc((100cqw - 24px) / ${(chars * 0.57).toFixed(1)}))` }}>
          <thead className="text-xs text-slate-500 dark:text-slate-400">
            <tr>
              <th className="py-1.5 text-left font-medium">Month</th>
              {['Income', 'All spent', 'Net'].map((h) => <th key={h} className="py-1.5 pl-2 text-right font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map((r) => (
              <tr key={r.month}>
                <td className="py-2">{shortMonthLabel(r.month)} '{r.month.slice(2, 4)}</td>
                {r.cells.map((c, i) => <td key={i} className="py-2 pl-2 text-right">{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}
