import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Account, type Transaction } from './db'
import { monthRange, today } from './dates'
import { sortAccounts } from './reorder'

export const useCategories = () => useLiveQuery(() => db.categories.orderBy('order').toArray(), [])
export const useAccounts = () => useLiveQuery(async () => sortAccounts(await db.accounts.toArray()), [])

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

/** How a transaction changes one account's balance (transfers take from one account and add to the other). */
export function accountDelta(t: Pick<Transaction, 'type' | 'amount' | 'accountId' | 'toAccountId'>, accountId: number) {
  let d = 0
  if (t.accountId === accountId) d += t.type === 'income' ? t.amount : -t.amount
  if (t.type === 'transfer' && t.toAccountId === accountId) d += t.amount
  return d
}

/** Current balance of every account: its opening balance plus everything dated today or earlier. */
export function computeBalances(accounts: Account[], txs: Transaction[], upTo = today()) {
  const m = new Map(accounts.map((a) => [a.id, a.openingBalance ?? 0]))
  for (const t of txs) {
    if (t.date > upTo) continue
    if (m.has(t.accountId)) m.set(t.accountId, m.get(t.accountId)! + accountDelta({ ...t, toAccountId: undefined }, t.accountId))
    if (t.type === 'transfer' && t.toAccountId !== undefined && m.has(t.toAccountId) && t.toAccountId !== t.accountId)
      m.set(t.toAccountId, m.get(t.toAccountId)! + t.amount)
  }
  return m
}

export const useBalances = () =>
  useLiveQuery(async () => {
    const [accounts, txs] = await Promise.all([db.accounts.toArray(), db.transactions.toArray()])
    return { accounts: sortAccounts(accounts), balances: computeBalances(accounts, txs) }
  }, [])

/** Signed amount for display: income +, expense −, transfers neutral (or ± when viewed from one account). */
export function displayAmount(t: Pick<Transaction, 'type' | 'amount' | 'accountId' | 'toAccountId'>, fromAccount?: number) {
  if (t.type === 'transfer') return fromAccount !== undefined ? accountDelta(t, fromAccount) : t.amount
  return t.type === 'income' ? t.amount : -t.amount
}

export function spendByCategory(txs: Transaction[]) {
  const m = new Map<number, number>()
  for (const t of txs) if (t.type === 'expense') m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + t.amount)
  return m
}
