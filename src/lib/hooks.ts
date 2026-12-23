import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Account, type Transaction } from './db'
import { monthRange, today } from './dates'
import { sortAccounts } from './reorder'
import { rollUp } from './funds'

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

/**
 * How a transaction changes the balance of one account, or of a group of accounts (a bank and its funds).
 * Transfers take from one account and add to the other, so a transfer inside the group nets to zero.
 */
export function accountDelta(t: Pick<Transaction, 'type' | 'amount' | 'accountId' | 'toAccountId' | 'asideFrom' | 'asideTo'>, account: number | Set<number>) {
  const has = (id?: number) => id !== undefined && (typeof account === 'number' ? id === account : account.has(id))
  let d = 0
  if (has(t.accountId)) d += t.type === 'income' ? t.amount : -t.amount
  if (t.type === 'transfer' && has(t.toAccountId)) d += t.amount
  // A card purchase also moves its money from a fund to the one that pays the card.
  if (t.type === 'expense' && t.asideFrom !== undefined && t.asideTo !== undefined) {
    if (has(t.asideFrom)) d -= t.amount
    if (has(t.asideTo)) d += t.amount
  }
  return d
}

/** Current balance of every account: its opening balance plus everything dated today or earlier. */
export function computeBalances(accounts: Account[], txs: Transaction[], upTo = today()) {
  const m = new Map(accounts.map((a) => [a.id, a.openingBalance ?? 0]))
  for (const t of txs) {
    if (t.date > upTo) continue
    for (const id of new Set([t.accountId, t.toAccountId, t.asideFrom, t.asideTo]))
      if (id !== undefined && m.has(id)) m.set(id, m.get(id)! + accountDelta(t, id))
  }
  return m
}

/**
 * Balances as of `upTo` (default today). `balances` is each account's own money; `totals` adds a bank's funds to it.
 */
export const useBalances = (upTo?: string) =>
  useLiveQuery(async () => {
    const [accounts, txs] = await Promise.all([db.accounts.toArray(), db.transactions.toArray()])
    const balances = computeBalances(accounts, txs, upTo)
    return { accounts: sortAccounts(accounts), balances, totals: rollUp(accounts, balances) }
  }, [upTo])

/** Every transaction that changes any of these accounts, including money set aside from or into them. */
export async function txsTouching(ids: number[]) {
  const has = (id?: number) => id !== undefined && ids.includes(id)
  return db.transactions.filter((t) => has(t.accountId) || has(t.toAccountId) || has(t.asideFrom) || has(t.asideTo)).toArray()
}

/** Signed amount for display: income +, expense −, transfers neutral (or ± when viewed from one account). */
export function displayAmount(t: Pick<Transaction, 'type' | 'amount' | 'accountId' | 'toAccountId' | 'asideFrom' | 'asideTo'>, fromAccount?: number | Set<number>) {
  if (fromAccount !== undefined && t.asideFrom !== undefined) return accountDelta(t, fromAccount)
  if (t.type === 'transfer') return fromAccount !== undefined ? accountDelta(t, fromAccount) : t.amount
  return t.type === 'income' ? t.amount : -t.amount
}

/** What counts against the monthly budgets, by category: everything but expenses on a trip, which has its own budget. */
export const budgetSpend = (txs: Transaction[]) => spendByCategory(txs.filter((t) => t.tripId === undefined))

export function spendByCategory(txs: Transaction[]) {
  const m = new Map<number, number>()
  for (const t of txs) if (t.type === 'expense') m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + t.amount)
  return m
}
