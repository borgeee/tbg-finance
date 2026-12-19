import type { Transaction } from './db'

/**
 * Expenses paid with guilt-free money: straight from an account that month's income landed in, rather than from an
 * account or fund it was moved to. Worked out month by month, so it also holds for a list spanning several months.
 */
export function guiltFreeExpenses(txs: Transaction[]): Set<number> {
  const key = (t: Transaction) => `${t.date.slice(0, 7)}|${t.accountId}`
  const incomeAccounts = new Set(txs.filter((t) => t.type === 'income').map(key))
  return new Set(txs.filter((t) => t.type === 'expense' && incomeAccounts.has(key(t))).map((t) => t.id))
}
