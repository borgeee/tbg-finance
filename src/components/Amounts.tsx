export type Row = { label: string; value: string; red?: boolean }

/** "Budget left" (or "Over budget") and "Spent ₱x / ₱y". */
export const budgetRows = (left: number, spent: number, budget: number, fmt: (c: number) => string): Row[] => [
  left < 0 ? { label: 'Over budget', value: fmt(-left), red: true } : { label: 'Budget left', value: fmt(left) },
  { label: 'Spent', value: `${fmt(spent)} / ${fmt(budget)}` },
]

/** Labelled amounts below a budget's bar, the amounts lined up on the right. */
export function Amounts({ rows }: { rows: Row[] }) {
  return (
    <span className="block space-y-0.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
      {rows.map((r) => (
        <span key={r.label} className={`flex justify-between gap-2 whitespace-nowrap ${r.red ? 'font-semibold text-rose-600 dark:text-rose-400' : ''}`}>
          <span>{r.label}</span>
          <span className={r.red ? '' : 'text-slate-700 dark:text-slate-200'}>{r.value}</span>
        </span>
      ))}
    </span>
  )
}
