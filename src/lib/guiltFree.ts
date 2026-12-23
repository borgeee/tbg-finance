import type { Account, Category, Transaction } from './db'

/** Whether an account holds guilt-free money: as set on the account, or by its name until that's set. */
export const isGuiltFree = (a: Pick<Account, 'guiltFree' | 'name'>) => a.guiltFree ?? /guilt/i.test(a.name)

/** Accounts holding guilt-free money, with the funds inside them. */
export function guiltFreeAccounts(accounts: Account[]): Set<number> {
  const ids = new Set(accounts.filter(isGuiltFree).map((a) => a.id))
  for (const a of accounts) if (a.parentId !== undefined && ids.has(a.parentId)) ids.add(a.id)
  return ids
}

/**
 * Expenses paid with guilt-free money: from a guilt-free account, on a card with that money set aside, or from another fund it has to pay back. Without one, it's what was paid straight from an
 * account that month's income landed in, worked out month by month so it also holds for a list spanning several.
 * `covered` is what other accounts paid back for them: an expense covered in full isn't guilt-free spending.
 */
export function guiltFreeExpenses(txs: Transaction[], accounts: Account[], covered: Map<number, number> = new Map()): Set<number> {
  const free = guiltFreeAccounts(accounts)
  const expenses = txs.filter((t) => t.type === 'expense')
  if (free.size) return new Set(expenses.filter((t) => free.has(t.asideFrom ?? t.owedBy ?? t.accountId) && (covered.get(t.id) ?? 0) < t.amount).map((t) => t.id))
  const key = (t: Transaction) => `${t.date.slice(0, 7)}|${t.type === 'expense' ? (t.asideFrom ?? t.accountId) : t.accountId}`
  const incomeAccounts = new Set(txs.filter((t) => t.type === 'income').map(key))
  return new Set(expenses.filter((t) => incomeAccounts.has(key(t))).map((t) => t.id))
}

/** Guilt-free spending: with guilt-free money (`free`), or in a Guilt-free category whichever account paid. By the account that paid, guilt-free accounts first, then the most spent. */
export function guiltFreeByAccount(txs: Transaction[], accounts: Account[], categories: Category[], free: Set<number>) {
  const cats = new Map(categories.map((c) => [c.id, c]))
  const isFree = (id: number) => [cats.get(id), cats.get(cats.get(id)?.parentId ?? 0)].some((c) => c && /guilt/i.test(c.name))
  const by = new Map<number, Transaction[]>()
  for (const t of txs) if (t.type === 'expense' && (free.has(t.id) || isFree(t.categoryId))) by.set(t.accountId, [...(by.get(t.accountId) ?? []), t])
  const own = guiltFreeAccounts(accounts)
  return [...by]
    .map(([id, list]) => ({ id, list, amount: list.reduce((s, t) => s + t.amount, 0) }))
    .sort((a, b) => Number(own.has(b.id)) - Number(own.has(a.id)) || b.amount - a.amount)
}

/** What was put in the guilt-free accounts: transfers in (less any moved back out) and income added directly. Paying another fund back isn't counted: the expense already was. */
export function guiltFreeAdded(txs: Transaction[], free: Set<number>): number {
  let sum = 0
  for (const t of txs) {
    if (t.type === 'income' && free.has(t.accountId)) sum += t.amount
    // Lent, not moved: it comes back when it's paid back, which isn't counted either.
    if (t.type !== 'transfer' || t.owedBy !== undefined) continue
    const moved = t.amount - (t.payback ?? 0)
    if (t.toAccountId !== undefined && free.has(t.toAccountId)) sum += moved
    // Paying back what another account owed is money leaving: that expense isn't counted here.
    if (free.has(t.accountId)) sum -= t.paybackFor !== undefined && !free.has(t.paybackFor) ? t.amount : moved
  }
  return sum
}
