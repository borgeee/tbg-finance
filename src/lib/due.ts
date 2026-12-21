import type { Category, Transaction } from './db'
import { db } from './db'
import { withSubs } from './categories'
import { addDays, parseISODate, shiftMonth, shortDate, toISODate, today } from './dates'

/** Days before the due date to remind on (0 is the day itself). */
export const REMIND_DAYS = [7, 3, 1, 0]
/** A payment counts for the due date it's closest to, so overdue ones show for about two weeks. */
const NEAR = 15

/** A month's due date; the 29th–31st move to the last day of shorter months. */
export function dueDateIn(month: string, day: number) {
  const [y, m] = month.split('-').map(Number)
  return toISODate(new Date(y, m - 1, Math.min(day, new Date(y, m, 0).getDate())))
}

/** The due date a month before this one. */
export const previousDue = (day: number, date = `${today().slice(0, 7)}-01`) => dueDateIn(shiftMonth(date.slice(0, 7), -1), day)

export const daysUntil = (iso: string, now = today()) => Math.round((parseISODate(iso).getTime() - parseISODate(now).getTime()) / 86_400_000)

export interface Due {
  c: Category
  date: string
  /** Days from today; negative when overdue. */
  days: number
}

/** Whether a due date is paid: marked "Paid", or an expense in the category (or its subcategories) closest to that date. */
export function isSettled(c: Category, date: string, categories: Category[], txs: Transaction[]) {
  if (c.duePaid && c.duePaid >= date) return true
  return paidOn(c, date, categories, txs) !== undefined
}

/** The day of the latest expense that pays a due date, if any. */
function paidOn(c: Category, date: string, categories: Category[], txs: Transaction[]) {
  const ids = withSubs(categories, c.id)
  return txs
    .filter((t) => t.type === 'expense' && ids.has(t.categoryId) && Math.abs(daysUntil(t.date, date)) < NEAR)
    .map((t) => t.date)
    .sort()
    .at(-1)
}

/** Unpaid bills due within a week (or overdue), soonest first. A recorded expense in the category, or "Paid", settles one. */
export function dueSoon(categories: Category[], txs: Transaction[], now = today()): Due[] {
  const month = now.slice(0, 7)
  const out: Due[] = []
  for (const c of categories) {
    if (!c.dueDay || c.archived) continue
    for (const m of [shiftMonth(month, -1), month, shiftMonth(month, 1)]) {
      const date = dueDateIn(m, c.dueDay)
      const days = daysUntil(date, now)
      if (days > REMIND_DAYS[0] || days <= -NEAR) continue
      if (!isSettled(c, date, categories, txs)) out.push({ c, date, days })
    }
  }
  return out.sort((a, b) => a.days - b.days)
}

export interface Bill extends Due {
  paid: boolean
  /** The day it was paid, when an expense settled it (not when marked by hand). */
  paidOn?: string
  /** Not paid, and overdue or due within a week. */
  soon: boolean
}

/** This month's bills, plus unpaid ones from last month or due early next month. Unpaid first, each group with the latest due date on top. */
export function monthBills(categories: Category[], txs: Transaction[], now = today()): Bill[] {
  const month = now.slice(0, 7)
  const soon = dueSoon(categories, txs, now)
  const thisMonth = categories
    .filter((c) => c.dueDay && !c.archived)
    .map((c): Bill => {
      const date = dueDateIn(month, c.dueDay!)
      const days = daysUntil(date, now)
      const paid = isSettled(c, date, categories, txs)
      return { c, date, days, paid, paidOn: paidOn(c, date, categories, txs), soon: !paid && days <= REMIND_DAYS[0] }
    })
  const others = soon.filter((d) => d.date.slice(0, 7) !== month).map((d): Bill => ({ ...d, paid: false, soon: true }))
  return [...thisMonth, ...others].sort((a, b) => Number(a.paid) - Number(b.paid) || b.days - a.days)
}

export async function loadBills() {
  const now = today()
  const [categories, txs] = await Promise.all([
    db.categories.toArray(),
    db.transactions.where('date').between(addDays(now, -50), addDays(now, 50), true, true).toArray(),
  ])
  return monthBills(categories, txs, now)
}

/** Unpaid bills from the database, as of now. */
export async function loadDueSoon() {
  const now = today()
  const [categories, txs] = await Promise.all([
    db.categories.toArray(),
    db.transactions.where('date').between(addDays(now, -2 * NEAR), addDays(now, 2 * NEAR), true, true).toArray(),
  ])
  return dueSoon(categories, txs, now)
}

export function dueLabel({ days, date }: Due) {
  const when = days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : days > 0 ? `Due in ${days} days` : `Overdue by ${-days} ${days === -1 ? 'day' : 'days'}`
  return `${when} · ${shortDate(date)}`
}

export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`

/**
 * Opens Google Calendar with one monthly event, `before` days ahead of the due day, for you to save.
 * One event per reminder: Google drops all but the first day when a link repeats on several days of the month.
 */
export function calendarLink(c: Pick<Category, 'name' | 'icon'>, day: number, before: number, now = today()) {
  // A fixed day to repeat on. Reminders that fall in the month before stay on the 28th or earlier, so no month is skipped.
  const monthDay = day > before ? day - before : Math.min(31 + day - before, 28)
  // Start in the next month that has that day.
  let month = now.slice(0, 7)
  while (dueDateIn(month, monthDay) <= now || Number(dueDateIn(month, monthDay).slice(8)) !== monthDay) month = shiftMonth(month, 1)
  const stamp = dueDateIn(month, monthDay).replace(/-/g, '')
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${c.icon} ${c.name} is due on the ${ordinal(day)}`,
    details: 'Reminder from TBG Finance.',
    dates: `${stamp}T090000/${stamp}T091500`,
    recur: 'RRULE:FREQ=MONTHLY',
  })
  return `https://calendar.google.com/calendar/render?${q}`
}
