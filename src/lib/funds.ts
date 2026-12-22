import { today } from './dates'
import { inMonth } from './categories'
import type { Account, Category, Transaction } from './db'
import { sortAccounts } from './reorder'

/** Banks (and cash, cards) in your order, each with its funds in order. */
export function grouped<T extends Account>(accounts: T[]) {
  const sorted = sortAccounts(accounts)
  const ids = new Set(sorted.map((a) => a.id))
  // A fund whose bank is gone is shown as a top-level account.
  const top = sorted.filter((a) => a.parentId === undefined || !ids.has(a.parentId))
  return top.map((account) => ({ account, funds: sorted.filter((f) => f.parentId === account.id) }))
}

/** Where an expense was paid from: "Maya · Grocery" for a fund, or just the account. Nothing for other entries. */
export function paidFrom(t: Transaction, accounts: Map<number, Account>) {
  if (t.type !== 'expense') return undefined
  const a = accounts.get(t.accountId)
  // On a card: "Mcc · Grocery", with the fund its money was set aside from.
  if (t.asideFrom !== undefined) return [a?.name, accounts.get(t.asideFrom)?.name].filter(Boolean).join(' · ')
  return [accounts.get(a?.parentId ?? 0)?.name, a?.name].filter(Boolean).join(' · ')
}

/** Ids of banks that have funds (all their money lives in the funds). */
export const banksWithFunds = (accounts: Account[]) => new Set(accounts.filter((a) => a.parentId !== undefined).map((a) => a.parentId!))

/**
 * Accounts money can go in or out of: banks without funds, and funds (never a bank that has funds).
 * Hidden ones are left out, except any in `keep` (e.g. the account of a transaction being edited).
 */
export function postable<T extends Account>(accounts: T[], keep: (number | undefined)[] = []) {
  const keepSet = new Set(keep.filter((x): x is number => x !== undefined))
  const out: T[] = []
  for (const { account, funds } of grouped(accounts)) {
    const visible = (a: T) => keepSet.has(a.id) || (!a.archived && !account.archived)
    if (funds.length) out.push(...funds.filter(visible))
    else if (visible(account)) out.push(account)
  }
  return out
}

/** Adds each fund's balance to its bank, so a bank shows its total. */
export function rollUp(accounts: Account[], balances: Map<number, number>) {
  const totals = new Map(balances)
  for (const a of accounts)
    if (a.parentId !== undefined && totals.has(a.parentId)) totals.set(a.parentId, totals.get(a.parentId)! + (balances.get(a.id) ?? 0))
  return totals
}

/** The fund that pays for a category, if one is linked (hidden funds don't count). */
export const fundFor = (accounts: Account[] | undefined, categoryId: number) =>
  accounts?.find((a) => a.parentId !== undefined && a.categoryId === categoryId && !a.archived)

export interface BudgetLine {
  c: Category
  spent: number
  /** The monthly budget; for a fund without one, spent + what's still in the fund. */
  budget: number
  /** What's left of the budget this month (below zero when over it). */
  left: number
  fund?: Account
  /** What's in the fund now, leftovers from past months included. */
  fundLeft?: number
  /** For a budget split in halves, this month: which half ("1–15" or "16–31"). The amounts are then for that half. */
  period?: string
  /** Second half only: what was left from the first half (below zero when it went over), already in `budget`. */
  carry?: number
}

/** Last day of the first half of a month. */
export const HALF = 15

/** A split budget's two halves: the first gets half (rounded down), the second the rest plus what the first didn't use. */
export function halves(budget: number, firstSpent: number) {
  const first = Math.floor(budget / 2)
  return { first, carry: first - firstSpent, second: Math.max(budget - firstSpent, 0) }
}

/**
 * Budget lines for the current month with split budgets narrowed to the half we're in. `firstSpent` is each
 * category's spending from the 1st to the 15th. Other months are shown whole.
 */
export function inHalves(lines: BudgetLine[], firstSpent: Map<number, number>, month: string, now = today()): BudgetLine[] {
  if (month !== now.slice(0, 7)) return lines
  const second = Number(now.slice(8)) > HALF
  const [y, m] = month.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  return lines.map((l) => {
    if (l.c.split !== 'half' || !l.c.budget) return l
    const s1 = firstSpent.get(l.c.id) ?? 0
    const h = halves(l.c.budget, s1)
    if (!second) return { ...l, period: `1–${HALF}`, spent: s1, budget: h.first, left: h.first - s1 }
    const s2 = l.spent - s1
    return { ...l, period: `${HALF + 1}–${last}`, spent: s2, budget: h.second, left: l.c.budget - l.spent, carry: h.carry }
  })
}

/**
 * Budget lines for a month (YYYY-MM), for expense categories that apply in it: ones with a monthly budget, and ones paid from a linked fund.
 * A linked fund rolls over by itself. With a monthly budget too, the month is measured against the budget,
 * so going over shows even while the fund still covers it; without one, what's in the fund is what's left.
 */
export function budgetLines(categories: Category[], spentBy: Map<number, number>, accounts: Account[], balances: Map<number, number>, month: string): BudgetLine[] {
  const lines: BudgetLine[] = []
  for (const c of categories) {
    if (c.kind !== 'expense' || c.archived || !inMonth(c, month)) continue
    const spent = spentBy.get(c.id) ?? 0
    const fund = fundFor(accounts, c.id)
    if (fund) {
      const fundLeft = balances.get(fund.id) ?? 0
      if (c.budget) lines.push({ c, spent, budget: c.budget, left: c.budget - spent, fund, fundLeft })
      else lines.push({ c, spent, budget: Math.max(spent + fundLeft, 0), left: fundLeft, fund, fundLeft })
    } else if (c.budget) lines.push({ c, spent, budget: c.budget, left: c.budget - spent })
  }
  return lines
}
