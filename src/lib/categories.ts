import type { Category } from './db'

/** Main categories in your order, each with its subcategories in order. */
export function groupCategories<T extends Category>(categories: T[]) {
  const ids = new Set(categories.map((c) => c.id))
  const sorted = [...categories].sort((a, b) => a.order - b.order || a.id - b.id)
  // A subcategory whose parent is gone is treated as a main category.
  const top = sorted.filter((c) => c.parentId === undefined || !ids.has(c.parentId))
  return top.map((category) => ({ category, subs: sorted.filter((s) => s.parentId === category.id) }))
}

/** Copies of the categories where a subcategory's name reads "Housing › Mortgage", for lists and dropdowns. */
export function withFullNames<T extends Category>(categories: T[]): T[] {
  const byId = new Map(categories.map((c) => [c.id, c]))
  return categories.map((c) => {
    const parent = c.parentId !== undefined ? byId.get(c.parentId) : undefined
    return parent ? { ...c, name: `${parent.name} › ${c.name}` } : c
  })
}

/** A category and its subcategories (for filtering by a main category). */
export const withSubs = (categories: Category[], id: number) => new Set([id, ...categories.filter((c) => c.parentId === id).map((c) => c.id)])

/** The main category an id belongs to (itself, or its parent). */
export function topLevel(categories: Category[]) {
  const byId = new Map(categories.map((c) => [c.id, c]))
  return (id: number) => {
    const c = byId.get(id)
    return c?.parentId !== undefined && byId.has(c.parentId) ? c.parentId : id
  }
}

/** Every category in picking order (each main category followed by its subcategories), with full names. */
export function inPickingOrder<T extends Category>(categories: T[]): T[] {
  return withFullNames(groupCategories(categories).flatMap((g) => [g.category, ...g.subs]))
}

/** Whether a category's budget and due date apply in a month (YYYY-MM). */
/** Whether a budget (and due date) applies in a month (YYYY-MM, or a date in it): one of its months, and not skipped. */
export const inMonth = (c: Pick<Category, 'months' | 'skipped'>, month: string) =>
  (!c.months?.length || c.months.includes(Number(month.slice(5, 7)))) && !c.skipped?.includes(month.slice(0, 7))

const MONTH_NAMES = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'short' }))
export const monthName = (n: number) => MONTH_NAMES[n - 1]

/** "Every month", "Oct", "Oct – Dec", "Nov – Jan", "Jan, Apr, Jul" or "5 months". */
export function monthsLabel(months?: number[]) {
  const set = new Set(months ?? [])
  if (set.size === 0 || set.size === 12) return 'Every month'
  // One run of months in a row, possibly across the new year: it starts at the month whose previous one isn't picked.
  const starts = [...set].filter((m) => !set.has(m === 1 ? 12 : m - 1))
  if (starts.length === 1) {
    let end = starts[0]
    while (set.has(end === 12 ? 1 : end + 1)) end = end === 12 ? 1 : end + 1
    return end === starts[0] ? monthName(end) : `${monthName(starts[0])} – ${monthName(end)}`
  }
  return set.size <= 3 ? [...set].sort((a, b) => a - b).map(monthName).join(', ') : `${set.size} months`
}
