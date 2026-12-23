import type { Account, Category, Transaction } from './db'
import { db } from './db'
import { inMonth, monthName, withSubs } from './categories'
import { billAmount, cardForBill, paymentsTo } from './cards'
import { computeBalances } from './hooks'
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

/** The day a card's statement closed for a due date: the last cut-off before it. */
export function statementDate(cutoff: number, date: string) {
  const same = dueDateIn(date.slice(0, 7), cutoff)
  return same < date ? same : dueDateIn(shiftMonth(date.slice(0, 7), -1), cutoff)
}

/**
 * A card with a cut-off day: its bill is what was bought up to the cut-off (that day included). Payments go to the
 * oldest purchases first. A bill left unpaid shows by itself for about two weeks, then joins the next one.
 */
function cardBillState(c: Category, card: Account, date: string, txs: Transaction[], now: string): BillState {
  const closed = statementDate(card.cutoff!, date)
  const adds = (t: Transaction) => t.toAccountId === card.id || (t.type === 'income' && t.accountId === card.id)
  /** Owed on purchases up to a day, after every payment made up to `paidBy`. */
  const owedFor = (upTo: string, paidBy = now) =>
    Math.max(0, -(computeBalances([card], txs.filter((t) => t.date <= now && (t.date <= upTo || (adds(t) && t.date <= paidBy))), now).get(card.id) ?? 0))
  const before = previousDue(c.dueDay!, date)
  const apart = daysUntil(before, now) > -NEAR || (!!c.duePaid && c.duePaid >= before)
  const earlier = apart ? owedFor(statementDate(card.cutoff!, before)) : 0
  const owed = Math.max(0, owedFor(closed) - earlier)
  if (c.duePaid && c.duePaid >= date) return { paid: true }
  if (owed > 0) return { paid: false, owed }
  const paidOn = paymentsTo(card, txs).filter((t) => t.date > closed && t.date <= now && daysUntil(t.date, date) < NEAR).map((t) => t.date).sort().at(-1)
  return paidOn && owedFor(closed, closed) > 0 ? { paid: true, paidOn } : { paid: false, nothing: true, owed: 0 }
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
  if (card?.cutoff) return cardBillState(c, card, date, txs, now)
  if (card) {
    const paidOn = last(paymentsTo(card, txs))
    if (paidOn || marked) return { paid: true, paidOn }
    const owed = billAmount(card, date, txs, now)
    return { paid: false, nothing: owed === 0, owed }
  }
  const ids = withSubs(categories, c.id)
  // Spending on a trip (say, internet while away) doesn't pay the bill at home.
  const paidOn = last(txs.filter((t) => t.type === 'expense' && t.tripId === undefined && ids.has(t.categoryId)))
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
      if (!inMonth(c, m)) continue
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
 * latest due date on top. What's spent on a card after its due date shows once the month it's due in starts (or a week
 * before, if that's sooner).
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
    const card = cardForBill(data.accounts, c.id)
    if (card) {
      // What's owed on a card shows once: under its overdue date, or else the one it's next due on.
      // With a cut-off day each bill has its own amount, so both show.
      if (late && !card.cutoff) continue
      if (!(current.days < 0 && current.nothing)) out.push(current)
      if (next.soon && (card.cutoff || !open(current))) out.push(next)
    } else {
      out.push(current)
      if (next.soon) out.push(next)
    }
  }
  const rank = (b: Bill) => (b.nothing ? 2 : b.paid ? 1 : 0)
  // Bills only in some months (e.g. Oct – Dec) don't show in the others.
  return out.filter((b) => inMonth(b.c, b.date)).sort((a, b) => rank(a) - rank(b) || b.days - a.days)
}

export interface CardBill extends BillState {
  date: string
  days: number
  /** First and last day of the purchases on this bill. */
  from: string
  to: string
  /** The cut-off hasn't passed, so purchases are still being added. */
  building: boolean
}

/** A card's bills now: any still to pay (or just paid), then the one building up until the next cut-off. Needs a due day and a cut-off day. */
export function cardBills(card: Account, categories: Category[], txs: Transaction[], now = today()): CardBill[] {
  const c = categories.find((x) => x.id === card.categoryId)
  if (!card.cutoff || !c?.dueDay) return []
  const at = (offset: number): CardBill => {
    const date = dueDateIn(shiftMonth(now.slice(0, 7), offset), c.dueDay!)
    const to = statementDate(card.cutoff!, date)
    const from = addDays(statementDate(card.cutoff!, previousDue(c.dueDay!, date)), 1)
    return { date, days: daysUntil(date, now), from, to, building: to >= now, ...cardBillState(c, card, date, txs, now) }
  }
  const all = [-1, 0, 1, 2].map(at)
  const next = all.findIndex((b) => b.building)
  // Older ones only while they're unpaid; after about two weeks overdue they're part of the next bill.
  return all.slice(0, next + 1).filter((b, i) => b.building || (b.days > -NEAR && (i === next - 1 ? !b.nothing || b.days >= 0 : !!b.owed)))
}

async function billData(): Promise<BillData> {
  const [categories, accounts, txs] = await Promise.all([db.categories.toArray(), db.accounts.toArray(), db.transactions.toArray()])
  return { categories, accounts, txs }
}

/** The next due date from today on, in a month it applies in. */
export function nextDue(c: Category, now = today()) {
  for (let i = 0; i <= 12; i++) {
    const m = shiftMonth(now.slice(0, 7), i)
    if (inMonth(c, m) && dueDateIn(m, c.dueDay!) >= now) return dueDateIn(m, c.dueDay!)
  }
  return dueDateIn(now.slice(0, 7), c.dueDay!)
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
export function calendarLink(c: Pick<Category, 'name' | 'icon' | 'months'>, day: number, before: number, now = today()) {
  // A fixed day to repeat on. Reminders that fall in the month before stay on the 28th or earlier, so no month is skipped.
  const monthDay = day > before ? day - before : Math.min(31 + day - before, 28)
  // With only some months, a reminder that falls in the month before the due date repeats in the months before them.
  const months = c.months?.length && c.months.length < 12 ? c.months.map((m) => (day > before ? m : m === 1 ? 12 : m - 1)).sort((a, b) => a - b) : null
  // Start in the next month that has that day (and that it repeats in).
  let month = now.slice(0, 7)
  for (let i = 0; i < 24 && (dueDateIn(month, monthDay) <= now || Number(dueDateIn(month, monthDay).slice(8)) !== monthDay || (months && !months.includes(Number(month.slice(5))))); i++) month = shiftMonth(month, 1)
  const stamp = dueDateIn(month, monthDay).replace(/-/g, '')
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${c.icon} ${c.name} is due on the ${ordinal(day)}${months ? ` (${c.months!.map(monthName).join(', ')})` : ''}`,
    details: 'Reminder from TBG Finance.',
    dates: `${stamp}T090000/${stamp}T091500`,
    recur: `RRULE:FREQ=MONTHLY${months ? `;BYMONTH=${months.join(',')}` : ''}`,
  })
  return `https://calendar.google.com/calendar/render?${q}`
}
