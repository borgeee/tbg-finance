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
