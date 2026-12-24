import { useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { FileUp } from 'lucide-react'
import { Picker, accountGroups, categoryGroups } from '../components/Picker'
import { Card, Header, SectionTitle, Segmented, btnPrimary, btnSecondary } from '../components/ui'
import { db, type TxType } from '../lib/db'
import { dayLabel } from '../lib/dates'
import { parseCsv } from '../lib/csv'
import { useAccounts, useCategories } from '../lib/hooks'
import { DATE_FORMAT_LABEL, guessColumns, guessDateFormat, parseBankAmount, parseBankDate, type DateFormat } from '../lib/importer'
import { formatMoney } from '../lib/money'
import { goBack } from '../lib/router'
import { useCurrency } from '../lib/settings'
import { postable } from '../lib/funds'
import { tell } from '../lib/ask'

interface Mapping {
  hasHeader: boolean
  date: number
  description: number
  amountMode: 'single' | 'split'
  amount: number
  debit: number
  credit: number
  /** Our own export has Type and Category columns. */
  type: number
  category: number
  dateFormat: DateFormat
  negativeIsExpense: boolean
}

interface Row {
  index: number
  date: string
  note: string
  amount: number
  type: TxType
  /** Suggested choice: "c:<categoryId>" or "t:<other account id>" (a transfer to/from another of your accounts). */
  choice?: string
  duplicate: boolean
  /** Why it's flagged: same transaction, or a transfer already recorded from the other account. */
  duplicateOf?: 'transaction' | 'transfer'
}

const DAY = 86_400_000
const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY

const label = 'mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300'

export default function Import() {
  const currency = useCurrency()
  const categories = useCategories()
  const accounts = useAccounts()
  const existing = useLiveQuery(() => db.transactions.toArray(), [])
  const fileInput = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  const [raw, setRaw] = useState<string[][] | null>(null)
  const [map, setMap] = useState<Mapping | null>(null)
  const [accountId, setAccountId] = useState<number | undefined>()
  const [excluded, setExcluded] = useState<Set<number>>(new Set())
  /** Category or transfer picked by hand, by row index. */
  const [overrides, setOverrides] = useState<Map<number, string>>(new Map())
  /** Possible duplicates the user chose to import anyway (they start unticked). */
  const [forced, setForced] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)

  const pick = async (file?: File) => {
    if (!file) return
    const rows = parseCsv(await file.text())
    if (fileInput.current) fileInput.current.value = ''
    if (rows.length < 2) return tell("Couldn't read that file", "It doesn't look like a CSV with transactions.")
    const g = guessColumns(rows[0])
    const hasHeader = g.date >= 0
    const dateCol = hasHeader ? g.date : 0
    const body = hasHeader ? rows.slice(1) : rows
    setFileName(file.name)
    setRaw(rows)
    setExcluded(new Set())
    setOverrides(new Map())
    setForced(new Set())
    setMap({
      hasHeader,
      date: dateCol,
      description: g.description >= 0 ? g.description : Math.min(1, rows[0].length - 1),
      amountMode: g.amount < 0 && g.debit >= 0 && g.credit >= 0 ? 'split' : 'single',
      amount: g.amount >= 0 ? g.amount : rows[0].length - 1,
      debit: g.debit,
      credit: g.credit,
      type: g.type,
      category: g.category,
      dateFormat: guessDateFormat(body.map((r) => r[dateCol] ?? '')),
      negativeIsExpense: true,
    })
  }

  const setM = (patch: Partial<Mapping>) => setMap((m) => (m ? { ...m, ...patch } : m))

  // Learn categories from notes you've already categorised ("TESCO STORES" → Groceries).
  const learned = useMemo(() => {
    const m = new Map<string, number>()
    for (const t of [...(existing ?? [])].sort((a, b) => a.createdAt - b.createdAt))
      if (t.note && t.type !== 'transfer') m.set(`${t.type}|${t.note.trim().toLowerCase()}`, t.categoryId)
    return m
  }, [existing])

  const activeAccounts = accounts ? postable(accounts) : []
  const account = accountId ?? activeAccounts[0]?.id

  /** An existing transfer that this bank row is the other side of (same amount, within 3 days). */
  const matchingTransfer = (r: { type: TxType; amount: number; date: string }, other?: number) =>
    existing?.find(
      (t) =>
        t.type === 'transfer' &&
        t.amount === r.amount &&
        daysApart(t.date, r.date) <= 3 &&
        (r.type === 'expense' ? t.accountId === account && (other === undefined || t.toAccountId === other) : t.toAccountId === account && (other === undefined || t.accountId === other)),
    )

  const parsed = useMemo(() => {
    if (!raw || !map || !categories || !existing) return null
    const transfers = existing.filter((t) => t.type === 'transfer')
    const body = map.hasHeader ? raw.slice(1) : raw
    const fallback = {
      expense: categories.find((c) => c.kind === 'expense' && c.name === 'Other')?.id ?? categories.find((c) => c.kind === 'expense')?.id,
      income: categories.find((c) => c.kind === 'income' && c.name === 'Other income')?.id ?? categories.find((c) => c.kind === 'income')?.id,
    }
    const byName = new Map(categories.map((c) => [`${c.kind}|${c.name.toLowerCase()}`, c.id]))
    const seen = new Set(existing.map((t) => `${t.date}|${t.type}|${t.amount}|${t.note.trim().toLowerCase()}`))
    const rows: Row[] = []
    let skipped = 0
    body.forEach((r, index) => {
      const date = parseBankDate(r[map.date] ?? '', map.dateFormat)
      let signed: number | null
      if (map.amountMode === 'split') {
        const out = parseBankAmount(r[map.debit] ?? '')
        const inn = parseBankAmount(r[map.credit] ?? '')
        signed = out ? -Math.abs(out) : inn ? Math.abs(inn) : null
      } else {
        const a = parseBankAmount(r[map.amount] ?? '')
        const t = map.type >= 0 ? (r[map.type] ?? '').trim().toLowerCase() : ''
        signed = a === null ? null : t === 'expense' ? -Math.abs(a) : t === 'income' ? Math.abs(a) : map.negativeIsExpense ? a : -a
      }
      if (!date || !signed) return void skipped++
      const type: TxType = signed < 0 ? 'expense' : 'income'
      const note = (r[map.description] ?? '').trim().replace(/\s+/g, ' ').slice(0, 80)
      const amount = Math.abs(signed)
      const fromFile = map.category >= 0 ? byName.get(`${type}|${(r[map.category] ?? '').trim().toLowerCase()}`) : undefined
      const row = { date, amount, type }
      // Money moved between your own accounts: already recorded from the other account's side?
      const known = matchingTransfer(row)
      if (known) {
        const other = type === 'expense' ? known.toAccountId! : known.accountId
        return void rows.push({ index, date, note, amount, type, duplicate: true, duplicateOf: 'transfer', choice: `t:${other}` })
      }
      // Same description as an earlier transfer from/to this account? Suggest a transfer again.
      const lower = note.toLowerCase()
      const prev = transfers.find((t) => t.note.trim().toLowerCase() === lower && (type === 'expense' ? t.accountId === account : t.toAccountId === account))
      const duplicate = seen.has(`${date}|${type}|${amount}|${lower}`)
      const choice = prev
        ? `t:${type === 'expense' ? prev.toAccountId : prev.accountId}`
        : `c:${fromFile ?? learned.get(`${type}|${lower}`) ?? fallback[type]}`
      rows.push({ index, date, note, amount, type, duplicate, duplicateOf: duplicate ? 'transaction' : undefined, choice })
    })
    return { rows, skipped }
  }, [raw, map, categories, existing, learned, account]) // eslint-disable-line react-hooks/exhaustive-deps

  const isIncluded = (r: Row) => (r.duplicate ? forced.has(r.index) : !excluded.has(r.index))
  const chosen = parsed?.rows.filter(isIncluded) ?? []
  const toggle = (r: Row) => {
    const [set, update] = r.duplicate ? [forced, setForced] : [excluded, setExcluded]
    const next = new Set(set)
    next.has(r.index) ? next.delete(r.index) : next.add(r.index)
    update(next)
  }
  const choiceFor = (r: Row) => overrides.get(r.index) ?? r.choice

  const doImport = async () => {
    if (!account || chosen.length === 0) return
    setBusy(true)
    const now = Date.now()
    await db.transactions.bulkAdd(
      chosen.map((r, i) => {
        const [kind, value] = (choiceFor(r) ?? '').split(':')
        const id = Number(value)
        const base = { amount: r.amount, date: r.date, note: r.note, createdAt: now + i }
        if (kind === 't')
          // Money out goes from this account to the other; money in comes from the other.
          return r.type === 'expense'
            ? { ...base, type: 'transfer' as const, categoryId: 0, accountId: account, toAccountId: id }
            : { ...base, type: 'transfer' as const, categoryId: 0, accountId: id, toAccountId: account }
        return { ...base, type: r.type, categoryId: id, accountId: account }
      }),
    )
    tell('Import finished', `${chosen.length} ${chosen.length === 1 ? 'transaction' : 'transactions'} added.`)
    goBack('/settings/data')
  }

  // What each row can be: a category, or a transfer with another of your accounts.
  const groupsFor = (type: TxType) => [
    ...categoryGroups((categories ?? []).filter((c) => c.kind === type && !c.archived), { prefix: 'c:' }),
    {
      title: type === 'expense' ? 'Transfer to' : 'Transfer from',
      options: activeAccounts.filter((a) => a.id !== account).map((a) => ({ value: `t:${a.id}`, label: a.name, icon: '↔️', short: `${type === 'expense' ? 'To' : 'From'} ${a.name}` })),
    },
  ]
  const rowGroups = { expense: groupsFor('expense'), income: groupsFor('income') }

  const headers = raw ? (map?.hasHeader ? raw[0] : raw[0].map((_, i) => `Column ${i + 1}`)) : []
  const colSelect = (title: string, value: number, onChange: (v: number) => void, allowNone = false) => (
    <Picker
      title={title}
      value={String(value)}
      onChange={(v) => onChange(Number(v))}
      groups={[{ options: [...(allowNone ? [{ value: '-1', label: 'None' }] : []), ...headers.map((h, i) => ({ value: String(i), label: h || `Column ${i + 1}`, note: raw?.[map?.hasHeader ? 1 : 0]?.[i]?.slice(0, 40) }))] }]}
    />
  )

  return (
    <>
      <Header title="Import bank statement" back="/settings/data" />
      <div className="space-y-5 px-4 pb-28">
        <Card className="p-4">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Download your statement from your bank's website or app as a <b>CSV</b> file, then choose it here. You'll check everything before it's added.
          </p>
          <button onClick={() => fileInput.current?.click()} className={`${raw ? btnSecondary : btnPrimary} mt-4 w-full`}>
            <FileUp size={18} /> {raw ? `Change file (${fileName})` : 'Choose CSV file'}
          </button>
          <input ref={fileInput} type="file" accept=".csv,text/csv,text/plain,text/comma-separated-values" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
        </Card>

        {raw && map && (
          <div>
            <SectionTitle>Columns</SectionTitle>
            <Card className="space-y-3 p-4">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={map.hasHeader} onChange={(e) => setM({ hasHeader: e.target.checked })} className="size-4 accent-[#4d6bbf]" />
                First row is column names
              </label>
              <div className="grid grid-cols-2 gap-3">
                <div><span className={label}>Date</span>{colSelect('Date', map.date, (v) => setM({ date: v }))}</div>
                <div>
                  <span className={label}>Date format</span>
                  <Picker title="Date format" value={map.dateFormat} onChange={(v) => setM({ dateFormat: v as DateFormat })} groups={[{ options: (Object.keys(DATE_FORMAT_LABEL) as DateFormat[]).map((f) => ({ value: f, label: DATE_FORMAT_LABEL[f] })) }]} />
                </div>
              </div>
              <div><span className={label}>Description</span>{colSelect('Description', map.description, (v) => setM({ description: v }))}</div>
              <Segmented
                value={map.amountMode}
                onChange={(v) => setM({ amountMode: v })}
                options={[{ value: 'single', label: 'One amount column' }, { value: 'split', label: 'Money in / out' }]}
              />
              {map.amountMode === 'single' ? (
                <>
                  <div><span className={label}>Amount</span>{colSelect('Amount', map.amount, (v) => setM({ amount: v }))}</div>
                  {map.type < 0 && (
                    <div>
                      <span className={label}>Spending shows as</span>
                      <Picker title="Spending shows as" value={map.negativeIsExpense ? 'neg' : 'pos'} onChange={(v) => setM({ negativeIsExpense: v === 'neg' })} groups={[{ options: [{ value: 'neg', label: 'Negative numbers', note: 'e.g. -12.50' }, { value: 'pos', label: 'Positive numbers', note: 'e.g. 12.50' }] }]} />
                    </div>
                  )}
                </>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div><span className={label}>Money out</span>{colSelect('Money out', map.debit, (v) => setM({ debit: v }), true)}</div>
                  <div><span className={label}>Money in</span>{colSelect('Money in', map.credit, (v) => setM({ credit: v }), true)}</div>
                </div>
              )}
              <div>
                <span className={label}>Add to account</span>
                <Picker title="Add to account" value={String(account ?? '')} onChange={(v) => setAccountId(Number(v))} groups={accountGroups(accounts ?? [], { allowed: new Set(activeAccounts.map((a) => a.id)) })} />
              </div>
            </Card>
          </div>
        )}

        {parsed && categories && (
          <div>
            <SectionTitle>
              Preview · {chosen.length} of {parsed.rows.length} selected
            </SectionTitle>
            {(parsed.skipped > 0 || parsed.rows.some((r) => r.duplicate)) && (
              <p className="mb-2 px-1 text-sm text-slate-500 dark:text-slate-400">
                {parsed.rows.some((r) => r.duplicate) && `${parsed.rows.filter((r) => r.duplicate).length} look like transactions or transfers you already have and are unticked. `}
                {parsed.skipped > 0 && `${parsed.skipped} rows were skipped because the date or amount couldn't be read. Check the columns above.`}
              </p>
            )}
            <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
              {parsed.rows.length === 0 && <p className="p-4 text-sm text-slate-500">No transactions could be read. Check the columns and date format above.</p>}
              {parsed.rows.map((r) => {
                const on = isIncluded(r)
                const choice = choiceFor(r)
                // Picked "transfer" by hand and the other account's statement already added it?
                const pickedTransfer = choice?.startsWith('t:') && !r.duplicate ? matchingTransfer(r, Number(choice.slice(2))) : undefined
                return (
                  <div key={r.index} className={`flex items-start gap-3 px-4 py-3 ${on ? '' : 'opacity-50'}`}>
                    <input type="checkbox" checked={on} onChange={() => toggle(r)} aria-label={`Import ${r.note || 'row'}`} className="mt-1 size-4 shrink-0 accent-[#4d6bbf]" />
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between gap-2">
                        <span className="truncate text-sm font-medium">{r.note || '(no description)'}</span>
                        <span className={`shrink-0 text-sm font-semibold tabular-nums ${r.type === 'income' ? 'text-positive' : ''}`}>
                          {formatMoney(r.type === 'income' ? r.amount : -r.amount, currency, 'always')}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="shrink-0">{dayLabel(r.date)}</span>
                        {(r.duplicate || pickedTransfer) && (
                          <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                            {r.duplicateOf === 'transfer' || pickedTransfer ? 'Transfer already added?' : 'Already added?'}
                          </span>
                        )}
                        <Picker
                          title="Category or transfer"
                          value={choice ?? ''}
                          onChange={(v) => setOverrides(new Map(overrides).set(r.index, v))}
                          className="ml-auto flex min-w-0 max-w-[55%] items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-left text-xs dark:bg-slate-800"
                          groups={rowGroups[r.type]}
                        />
                      </div>
                    </div>
                  </div>
                )
              })}
            </Card>
          </div>
        )}
      </div>

      {parsed && parsed.rows.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 glass-bar border-t border-white/60 px-4 pb-[max(env(safe-area-inset-bottom),1rem)] pt-3 dark:border-white/10">
          <div className="mx-auto max-w-[30rem]">
            <button disabled={busy || chosen.length === 0} onClick={doImport} className={`${btnPrimary} w-full`}>
              {busy ? 'Importing…' : `Import ${chosen.length} transaction${chosen.length === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
