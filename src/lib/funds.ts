import { today, shiftMonth } from './dates'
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
  /** Split budgets: what earlier halves left over (below zero when they went over), already in `budget`. */
  carry?: number
}

/** Last day of the first half of a month. */
export const HALF = 15

/** A half month: "2026-12-a" is Dec 1–15, "2026-12-b" Dec 16–end. */
export const halfOf = (date: string) => `${date.slice(0, 7)}-${Number(date.slice(8, 10)) <= HALF ? 'a' : 'b'}`
export const nextHalf = (k: string) => (k.endsWith('-a') ? `${k.slice(0, 7)}-b` : `${shiftMonth(k.slice(0, 7), 1)}-a`)
export const prevHalf = (k: string) => (k.endsWith('-b') ? `${k.slice(0, 7)}-a` : `${shiftMonth(k.slice(0, 7), -1)}-b`)
/** First day of a half. */
export const halfStart = (k: string) => `${k.slice(0, 7)}-${k.endsWith('-a') ? '01' : String(HALF + 1)}`

/** "1–15", or "Dec 16–31" with the month. */
export function halfLabel(k: string, withMonth = false) {
  const [y, m] = k.slice(0, 7).split('-').map(Number)
  const days = k.endsWith('-a') ? `1–${HALF}` : `${HALF + 1}–${new Date(y, m, 0).getDate()}`
  return withMonth ? `${new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'short' })} ${days}` : days
}

/** Where a split budget's carry-over starts. */
export const splitStart = (c: Category, now = today()) => {
  const start = c.splitFrom ?? `${now.slice(0, 7)}-a`
  return start > halfOf(now) ? halfOf(now) : start
}

/** The earliest day any split budget needs spending from. */
export const splitSince = (categories: Category[] | undefined, now = today()) =>
  (categories ?? []).filter((c) => c.split === 'half' && c.budget).map((c) => halfStart(splitStart(c, now))).reduce((a, b) => (b < a ? b : a), `${now.slice(0, 7)}-01`)

/**
 * A split budget in the half `now` is in. Each half gets half the monthly budget (the first rounded down) plus what
 * was left over before it started (`splitCarry`) and what every half since `splitFrom` left over, less what they went over. Halves in months it doesn't apply in are skipped.
 * `txs` must reach back to the start (see `splitSince`).
 */
export function halfBudget(c: Category, txs: Transaction[], now = today()) {
  const B = c.budget ?? 0
  const share = (k: string) => (inMonth(c, k.slice(0, 7)) ? (k.endsWith('-a') ? Math.floor(B / 2) : B - Math.floor(B / 2)) : 0)
  const spentIn = new Map<string, number>()
  for (const t of txs) if (t.type === 'expense' && t.categoryId === c.id && t.date <= now) spentIn.set(halfOf(t.date), (spentIn.get(halfOf(t.date)) ?? 0) + t.amount)
  const key = halfOf(now)
  let carry = c.splitCarry ?? 0
  for (let k = splitStart(c, now), i = 0; k < key && i < 60; k = nextHalf(k), i++) if (inMonth(c, k.slice(0, 7))) carry += share(k) - (spentIn.get(k) ?? 0)
  const spent = spentIn.get(key) ?? 0
  const budget = share(key) + carry
  return { key, spent, carry, budget, left: budget - spent }
}

/**
 * Budget lines for the current month with split budgets narrowed to the half we're in, leftovers carried over.
 * `txs` reaches back to `splitSince`. Other months are shown whole.
 */
export function inHalves(lines: BudgetLine[], txs: Transaction[], month: string, now = today()): BudgetLine[] {
  if (month !== now.slice(0, 7)) return lines
  return lines.map((l) => {
    if (l.c.split !== 'half' || !l.c.budget) return l
    const h = halfBudget(l.c, txs, now)
    return { ...l, period: halfLabel(h.key), spent: h.spent, budget: Math.max(h.budget, 0), left: h.left, carry: h.carry }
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
