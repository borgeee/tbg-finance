import type { Account, Transaction } from './db'

/** Whether an account holds guilt-free money: as set on the account, or by its name until that's set. */
export const isGuiltFree = (a: Pick<Account, 'guiltFree' | 'name'>) => a.guiltFree ?? /guilt/i.test(a.name)

/** Accounts holding guilt-free money, with the funds inside them. */
export function guiltFreeAccounts(accounts: Account[]): Set<number> {
  const ids = new Set(accounts.filter(isGuiltFree).map((a) => a.id))
  for (const a of accounts) if (a.parentId !== undefined && ids.has(a.parentId)) ids.add(a.id)
  return ids
}

/**
 * Expenses paid with guilt-free money: from a guilt-free account, or on a card with that money set aside. Without one, it's what was paid straight from an
 * account that month's income landed in, worked out month by month so it also holds for a list spanning several.
 */
export function guiltFreeExpenses(txs: Transaction[], accounts: Account[]): Set<number> {
  const free = guiltFreeAccounts(accounts)
  const expenses = txs.filter((t) => t.type === 'expense')
  if (free.size) return new Set(expenses.filter((t) => free.has(t.asideFrom ?? t.accountId)).map((t) => t.id))
  const key = (t: Transaction) => `${t.date.slice(0, 7)}|${t.type === 'expense' ? (t.asideFrom ?? t.accountId) : t.accountId}`
  const incomeAccounts = new Set(txs.filter((t) => t.type === 'income').map(key))
  return new Set(expenses.filter((t) => incomeAccounts.has(key(t))).map((t) => t.id))
}

/** What was put in the guilt-free accounts: transfers in (less any moved back out) and income added directly. */
export function guiltFreeAdded(txs: Transaction[], free: Set<number>): number {
  let sum = 0
  for (const t of txs) {
    if (t.type === 'income' && free.has(t.accountId)) sum += t.amount
    if (t.type !== 'transfer') continue
    if (t.toAccountId !== undefined && free.has(t.toAccountId)) sum += t.amount
    if (free.has(t.accountId)) sum -= t.amount
  }
  return sum
}
