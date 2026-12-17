const pad = (n: number) => String(n).padStart(2, '0')

export const toISODate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const today = () => toISODate(new Date())
export const currentMonth = () => today().slice(0, 7)

export function parseISODate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}

/** Inclusive YYYY-MM-DD bounds of a month (string comparison works for ISO dates). */
export const monthRange = (month: string) => [`${month}-01`, `${month}-31`] as const

export function monthLabel(month: string) {
  return parseISODate(`${month}-01`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
}

export function daysLeftInMonth(month: string) {
  if (month !== currentMonth()) return 0
  const now = new Date()
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  return last - now.getDate() + 1
}

export function dayLabel(iso: string) {
  if (iso === today()) return 'Today'
  const y = new Date()
  y.setDate(y.getDate() - 1)
  if (iso === toISODate(y)) return 'Yesterday'
  const d = parseISODate(iso)
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' })
}

export function shortDate(iso: string) {
  return parseISODate(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

export function shortMonthLabel(month: string) {
  return parseISODate(`${month}-01`).toLocaleDateString(undefined, { month: 'short' })
}

export function addDays(iso: string, days: number) {
  const d = parseISODate(iso)
  d.setDate(d.getDate() + days)
  return toISODate(d)
}
