import type { Category } from './db'
import { shiftMonth, today } from './dates'
import { monthName } from './categories'

/** How often a fund's goal comes due, in months. */
export const GOAL_EVERY: { months: number; label: string }[] = [
  { months: 12, label: 'Yearly' },
  { months: 6, label: 'Every 6 months' },
  { months: 3, label: 'Quarterly' },
  { months: 2, label: 'Every 2 months' },
  { months: 1, label: 'Monthly' },
]
export const everyLabel = (n: number) => GOAL_EVERY.find((e) => e.months === n)?.label ?? `Every ${n} months`

const monthsApart = (from: string, to: string) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7))

/** The month (YYYY-MM) the goal is next due: its due month, or, once that's past, the next one after it. */
export function goalDue(goal: NonNullable<Category['goal']>, now = today()) {
  const month = now.slice(0, 7)
  let due = goal.next
  for (let i = 0; due < month && i < 600; i++) due = shiftMonth(due, goal.every)
  return due
}

export interface GoalState {
  amount: number
  due: string
  /** "Oct", or "Oct 2027" when it's not within the next 12 months' names. */
  dueLabel: string
  saved: number
  /** What's still needed (0 when it's ready). */
  short: number
  /** What to put in each month from next month until it's due, the due month included; 0 when it's ready. */
  perMonth: number
  /** Top-ups left before it's due: the months after this one, up to and including the due month (0 when it's due this month). */
  months: number
}

/** How a fund is doing on its goal: what's in the fund against what's due, and what to put in each month to be ready. */
export function goalState(goal: NonNullable<Category['goal']>, saved: number, now = today()): GoalState {
  const due = goalDue(goal, now)
  // This month's top-up is usually in already, so what's missing is spread over the months after it.
  const months = monthsApart(now.slice(0, 7), due)
  const short = Math.max(goal.amount - Math.max(saved, 0), 0)
  const dueLabel = `${monthName(Number(due.slice(5, 7)))}${months >= 12 ? ` ${due.slice(0, 4)}` : ''}`
  return { amount: goal.amount, due, dueLabel, saved, short, perMonth: Math.ceil(short / Math.max(months, 1)), months }
}
