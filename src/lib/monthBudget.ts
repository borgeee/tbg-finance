import { shiftMonth, today } from './dates'
import { db, type Category } from './db'

type Amounts = Pick<Category, 'budget' | 'budgetUntil'>

/** The amount a month (YYYY-MM) is under: an earlier one that ran until then or later, or the latest. */
const stepFor = (c: Amounts, month: string) => c.budgetUntil?.find((s) => s.until >= month)

/** A category's budget in a month (YYYY-MM), in cents. Each month keeps the amount it had. */
export const budgetIn = (c: Amounts, month: string) => {
  const step = stepFor(c, month)
  return step ? step.budget : c.budget
}

/**
 * The categories with the budget each has in a month. `budgetIn` still gives the right amount for that month and the
 * ones before it, as split budgets need for what's carried over.
 */
export const withBudgetsIn = <T extends Category>(categories: T[], month: string): T[] => categories.map((c) => (c.budgetUntil ? { ...c, budget: budgetIn(c, month) } : c))

/**
 * A budget's amounts once it's changed in a month. In a past month only that month changes. From this month on, it's the
 * new amount until the next change, and the months before keep theirs.
 */
export function changeBudget(c: Amounts, month: string, budget: number | undefined, now = today()): Amounts {
  let steps = [...(c.budgetUntil ?? [])]
  let latest = c.budget
  /** Ends a step at a month, with the amount it has there. */
  const endAt = (until: string) => {
    if (steps.some((s) => s.until === until)) return
    steps = [...steps, { until, budget: budgetIn({ budget: latest, budgetUntil: steps }, until) }].sort((a, b) => a.until.localeCompare(b.until))
  }
  endAt(shiftMonth(month, -1))
  if (month < now.slice(0, 7)) endAt(month)
  const at = steps.findIndex((s) => s.until >= month)
  if (at < 0) latest = budget
  else steps[at] = { ...steps[at], budget }
  // Two in a row with the same amount are one.
  steps = steps.filter((s, i) => s.budget !== (i + 1 < steps.length ? steps[i + 1].budget : latest))
  return { budget: latest, budgetUntil: steps.length ? steps.map((s) => (s.budget === undefined ? { until: s.until } : s)) : undefined }
}

/** The last month a change made in `month` is for: that month only when it's past, or undefined when it goes on. */
export const changeEnds = (c: Amounts, month: string, now = today()) => (month < now.slice(0, 7) ? month : stepFor(c, month)?.until)

export const saveBudget = (id: number, month: string, budget: number | undefined) =>
  db.transaction('rw', db.categories, async () => {
    const c = await db.categories.get(id)
    if (c) await db.categories.update(id, changeBudget(c, month, budget))
  })
