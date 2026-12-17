import { db } from './db'

/** Puts `ids` in this order. Their order slots are shared with items not in `ids`, which stay put. */
function plan<T extends { id: number }>(all: T[], ids: number[]) {
  const moving = new Set(ids)
  const queue = [...ids]
  return all.map((x) => (moving.has(x.id) ? queue.shift()! : x.id))
}

/** Saves a new order for some categories (e.g. the expense ones, or just those with a budget). */
export async function reorderCategories(ids: number[]) {
  await db.transaction('rw', db.categories, async () => {
    const all = (await db.categories.toArray()).sort((a, b) => a.order - b.order || a.id - b.id)
    const seq = plan(all, ids)
    const was = new Map(all.map((c) => [c.id, c.order]))
    await Promise.all(seq.map((id, i) => (was.get(id) !== i ? db.categories.update(id, { order: i }) : undefined)))
  })
}

/** Saves a new order for accounts. */
export async function reorderAccounts(ids: number[]) {
  await db.transaction('rw', db.accounts, async () => {
    const all = sortAccounts(await db.accounts.toArray())
    const seq = plan(all, ids)
    const was = new Map(all.map((a) => [a.id, a.order]))
    await Promise.all(seq.map((id, i) => (was.get(id) !== i ? db.accounts.update(id, { order: i }) : undefined)))
  })
}

/** Accounts in the order you arranged them (oldest first until you do). */
export const sortAccounts = <T extends { id: number; order?: number }>(list: T[]) =>
  [...list].sort((a, b) => (a.order ?? a.id) - (b.order ?? b.id) || a.id - b.id)

/** Order for a newly added item: after everything else. */
export const nextOrder = (list?: { order?: number }[]) => (list?.length ? Math.max(...list.map((x) => x.order ?? 0)) + 1 : 0)
