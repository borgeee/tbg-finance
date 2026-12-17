import { toISODate } from './dates'

export type DateFormat = 'YMD' | 'DMY' | 'MDY'
export const DATE_FORMAT_LABEL: Record<DateFormat, string> = { YMD: 'Year-Month-Day', DMY: 'Day/Month/Year', MDY: 'Month/Day/Year' }

function validDate(y: number, m: number, d: number) {
  if (y < 100) y += 2000
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1970 || y > 2100) return null
  const dt = new Date(y, m - 1, d)
  return dt.getMonth() === m - 1 ? toISODate(dt) : null
}

/** Reads numeric dates in the given order (a 4-digit first part is always year-first) or textual dates like "15 Dec 2026". */
export function parseBankDate(raw: string, format: DateFormat): string | null {
  const s = raw.trim()
  const m = s.match(/^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})/)
  if (m) {
    const [a, b, c] = [m[1], m[2], m[3]].map(Number)
    if (m[1].length === 4 || format === 'YMD') return validDate(a, b, c)
    return format === 'DMY' ? validDate(c, b, a) : validDate(c, a, b)
  }
  if (/[a-z]/i.test(s)) {
    const t = Date.parse(s)
    if (!Number.isNaN(t)) return toISODate(new Date(t))
  }
  return null
}

export function guessDateFormat(values: string[]): DateFormat {
  const order: DateFormat[] = navigator.language === 'en-US' ? ['YMD', 'MDY', 'DMY'] : ['YMD', 'DMY', 'MDY']
  const sample = values.filter((v) => v.trim()).slice(0, 200)
  return order.find((f) => sample.every((v) => parseBankDate(v, f))) ?? order[1]
}

/**
 * Parses bank amounts to signed cents: "-12.50", "(12.50)", "12.50-", "1,234.56", "1.234,56", "$ 12", "12,5".
 * The last "." or "," followed by 1–2 digits is the decimal point; others are thousands separators.
 */
export function parseBankAmount(raw: string): number | null {
  let s = raw.trim()
  if (!s) return null
  let negative = false
  if (/^\(.*\)$/.test(s)) (negative = true), (s = s.slice(1, -1))
  if (/-\s*$/.test(s)) (negative = !negative), (s = s.replace(/-\s*$/, ''))
  s = s.replace(/[^\d.,-]/g, '')
  if (s.startsWith('-')) (negative = !negative), (s = s.slice(1))
  if (!/\d/.test(s) || s.includes('-')) return null
  const dec = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','))
  const fracLen = dec >= 0 ? s.length - dec - 1 : 0
  const [intPart, frac] = dec >= 0 && fracLen >= 1 && fracLen <= 2 ? [s.slice(0, dec), s.slice(dec + 1)] : [s, '']
  const cents = Number(intPart.replace(/[.,]/g, '') || '0') * 100 + (frac ? Number(frac.padEnd(2, '0')) : 0)
  if (!Number.isFinite(cents)) return null
  return negative ? -cents : cents
}

export interface ColumnGuess {
  date: number
  description: number
  amount: number
  debit: number
  credit: number
  type: number
  category: number
}

/** Finds likely columns from header names. -1 means not found. */
export function guessColumns(headers: string[]): ColumnGuess {
  const h = headers.map((x) => x.trim().toLowerCase())
  const find = (re: RegExp, skip: number[] = []) => h.findIndex((x, i) => re.test(x) && !skip.includes(i))
  const date = find(/^(transaction |posting |posted |booking |value )?date|^date/)
  const debit = find(/debit|withdraw|paid out|money out|outflow/)
  const credit = find(/credit|deposit|paid in|money in|inflow/)
  const amount = find(/^amount|amount$|^value$|^sum$|^total$/, [debit, credit])
  const type = find(/^type$/)
  const category = find(/^category$/)
  const description = find(/desc|details|narrat|payee|merchant|memo|particulars|reference|^name$|^note$|^transaction$/, [date, amount, debit, credit, type, category])
  return { date, description, amount, debit, credit, type, category }
}
