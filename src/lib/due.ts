import type { Account, Category, Transaction } from './db'
import { db } from './db'
import { withSubs } from './categories'
import { billAmount, cardForBill, paymentsTo } from './cards'
import { parseISODate, shiftMonth, shortDate, toISODate, today } from './dates'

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
  /** Credit card bills: what's owed. */
  owed?: number
}

export interface BillData {
  categories: Category[]
  accounts: Account[]
  txs: Transaction[]
}

export interface BillState {
  paid: boolean
  /** The day it was paid, when an expense (or for a card, a transfer to it) settled it, not when marked by hand. */
  paidOn?: string
  /** A credit card with nothing owed for this date. */
  nothing?: boolean
  owed?: number
}

/**
 * Whether a due date is paid: marked "Paid", or an expense in the category (or its subcategories) closest to that date.
 * A credit card's bill is paid by a transfer to the card instead, and needs nothing when nothing's owed.
 */
export function billState(c: Category, date: string, { categories, accounts, txs }: BillData, now = today()): BillState {
  const near = (t: Transaction) => Math.abs(daysUntil(t.date, date)) < NEAR
  const last = (list: Transaction[]) => list.filter(near).map((t) => t.date).sort().at(-1)
  const marked = !!c.duePaid && c.duePaid >= date
  const card = cardForBill(accounts, c.id)
  if (card) {
    const paidOn = last(paymentsTo(card, txs))
    if (paidOn || marked) return { paid: true, paidOn }
    const owed = billAmount(card, date, txs, now)
    return { paid: false, nothing: owed === 0, owed }
  }
  const ids = withSubs(categories, c.id)
  const paidOn = last(txs.filter((t) => t.type === 'expense' && ids.has(t.categoryId)))
  return { paid: marked || paidOn !== undefined, paidOn }
}

/** Nothing left to do for a due date: it's paid, or it's a card with nothing owed. */
export function isSettled(c: Category, date: string, data: BillData, now = today()) {
  const s = billState(c, date, data, now)
  return s.paid || !!s.nothing
}

/** Unpaid bills due within a week (or overdue), soonest first. A recorded expense in the category, or "Paid", settles one. */
export function dueSoon(data: BillData, now = today()): Due[] {
  const month = now.slice(0, 7)
  const out: Due[] = []
  for (const c of data.categories) {
    if (!c.dueDay || c.archived) continue
    for (const m of [shiftMonth(month, -1), month, shiftMonth(month, 1)]) {
      const date = dueDateIn(m, c.dueDay)
      const days = daysUntil(date, now)
      if (days > REMIND_DAYS[0] || days <= -NEAR) continue
      const s = billState(c, date, data, now)
      if (!s.paid && !s.nothing) out.push({ c, date, days, owed: s.owed })
    }
  }
  return out.sort((a, b) => a.days - b.days)
}

export interface Bill extends Due, BillState {
  /** Not paid, and overdue or due within a week. */
  soon: boolean
}

/**
 * This month's bills, plus unpaid ones from last month or due early next month. Unpaid first, each group with the
 * latest due date on top. Once a card's due date has passed, what's owed since shows under its next one.
 */
export function monthBills(data: BillData, now = today()): Bill[] {
  const month = now.slice(0, 7)
  const out: Bill[] = []
  for (const c of data.categories) {
    if (!c.dueDay || c.archived) continue
    const bill = (m: string): Bill => {
      const date = dueDateIn(m, c.dueDay!)
      const days = daysUntil(date, now)
      const s = billState(c, date, data, now)
      return { c, date, days, ...s, soon: !s.paid && !s.nothing && days <= REMIND_DAYS[0] }
    }
    const open = (b: Bill) => !b.paid && !b.nothing
    const [last, current, next] = [shiftMonth(month, -1), month, shiftMonth(month, 1)].map(bill)
    const late = open(last) && last.days > -NEAR
    if (late) out.push(last)
    if (cardForBill(data.accounts, c.id)) {
      // What's owed on a card shows once: under its overdue date, or else the next one.
      if (late) continue
      const passed = current.days < 0
      if (!(passed && current.nothing)) out.push(current)
      if (passed ? !open(current) && (current.nothing || open(next)) : next.soon && !open(current)) out.push(next)
    } else {
      out.push(current)
      if (next.soon) out.push(next)
    }
  }
  const rank = (b: Bill) => (b.nothing ? 2 : b.paid ? 1 : 0)
  return out.sort((a, b) => rank(a) - rank(b) || b.days - a.days)
}

async function billData(): Promise<BillData> {
  const [categories, accounts, txs] = await Promise.all([db.categories.toArray(), db.accounts.toArray(), db.transactions.toArray()])
  return { categories, accounts, txs }
}

export const loadBills = async () => monthBills(await billData())

/** Unpaid bills from the database, as of now. */
export const loadDueSoon = async () => dueSoon(await billData())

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
