import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Transaction } from './db'
import { monthRange } from './dates'

export const useCategories = () => useLiveQuery(() => db.categories.orderBy('order').toArray(), [])
export const useAccounts = () => useLiveQuery(() => db.accounts.toArray(), [])

export const useMonthTransactions = (month: string) =>
  useLiveQuery(() => {
    const [from, to] = monthRange(month)
    return db.transactions.where('date').between(from, to, true, true).toArray()
  }, [month])

export const sortTransactions = (txs: Transaction[]) =>
  [...txs].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)

export const byId = <T extends { id: number }>(items: T[]) => new Map(items.map((i) => [i.id, i]))

export const sumOf = (txs: Transaction[], type: Transaction['type']) =>
  txs.reduce((s, t) => (t.type === type ? s + t.amount : s), 0)

export function spendByCategory(txs: Transaction[]) {
  const m = new Map<number, number>()
  for (const t of txs) if (t.type === 'expense') m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + t.amount)
  return m
}
