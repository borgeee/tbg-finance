import { computeBalances } from './hooks'
import { addDays, shiftMonth, today } from './dates'
import { inMonth } from './categories'
import { budgetIn, withBudgetsIn } from './monthBudget'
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

/** Money from outside the app added to a trip's fund. It's kept in the fund's opening balance. */
export const externalIn = (a: Partial<Account>) => Object.values(a.topUps ?? {}).reduce((s, v) => s + v, 0)

/** The start balance you entered: the opening balance less what came from outside later. */
export const startBalance = (a: Partial<Account>) => (a.openingBalance === undefined ? undefined : a.openingBalance - externalIn(a))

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
  /** A bill paid from a fund: what was transferred out of the fund after paying it this month (or half), taken off what's left. */
  movedOut?: number
}

/**
 * Spent from a category's fund under another category (e.g. "Other" paid from the Bankerohan fund): it counts against
 * that category's budget too. Not when another fund is to pay it back, or on a trip (that has its own budget).
 */
export const paidFromFundFor = (c: Category, fundId: number, t: Transaction) =>
  t.type === 'expense' && t.tripId === undefined && t.categoryId !== c.id && t.owedBy === undefined && (t.asideFrom ?? t.accountId) === fundId

/** What a category spent in these transactions: its own expenses, and others paid from its fund. */
export const spentFor = (c: Category, fund: Account | undefined, txs: Transaction[], spentBy?: Map<number, number>) =>
  (spentBy ? (spentBy.get(c.id) ?? 0) : txs.reduce((s, t) => (t.type === 'expense' && t.tripId === undefined && t.categoryId === c.id ? s + t.amount : s), 0)) +
  (fund ? txs.reduce((s, t) => (paidFromFundFor(c, fund.id, t) ? s + t.amount : s), 0) : 0)

/** What was transferred out of a fund to another account in these transactions, from `from` to `to` (dates, inclusive). */
const movedOutOf = (fundId: number, txs: Transaction[], from = '', to = '9999') =>
  txs.reduce((s, t) => (t.type === 'transfer' && t.accountId === fundId && t.toAccountId !== fundId && t.date >= from && t.date <= to ? s + t.amount : s), 0)

/**
 * A bill (a budget with a due day) paid from its fund: what was moved out of the fund after it was paid this month, from
 * `from` to `to`, e.g. what was left of a loan payment, sent to savings. It's used up. Before the bill is paid, or for a
 * budget without a due day, moving money (say, to another bank) doesn't count.
 */
export function movedAfterPaid(c: Category, fund: Account, txs: Transaction[], from: string, to: string) {
  if (!c.dueDay) return 0
  const month = to.slice(0, 7)
  const paid = txs
    .filter((t) => t.date.startsWith(month) && t.date <= to && t.type === 'expense' && t.tripId === undefined && (t.categoryId === c.id || paidFromFundFor(c, fund.id, t)))
    .map((t) => t.date)
    .sort()[0]
  return paid ? movedOutOf(fund.id, txs, paid > from ? paid : from, to) : 0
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

/** The half a top-up is for: one on payday (the 15th, or the last day of a month) is for the half that starts next. */
export function topUpHalf(date: string) {
  const day = Number(date.slice(8, 10))
  const [y, m] = date.slice(0, 7).split('-').map(Number)
  if (day === HALF) return `${date.slice(0, 7)}-b`
  if (day === new Date(y, m, 0).getDate()) return `${shiftMonth(date.slice(0, 7), 1)}-a`
  return halfOf(date)
}

/**
 * A split budget in the half `now` is in. Each half gets half the monthly budget (the first rounded down), or what was
 * topped up for it if that's more, plus what was carried over:
 * - paid from a fund: what was in the fund when the half started, i.e. the money really left over (a payday top-up for
 *   this half doesn't count as left over);
 * - otherwise: what every half since it was split left over, less what they went over.
 * `txs` is every transaction, and `accounts` every account, for the fund's balance.
 */
export function halfBudget(c: Category, txs: Transaction[], accounts: Account[], now = today()) {
  const share = (k: string) => {
    const B = budgetIn(c, k.slice(0, 7)) ?? 0
    return inMonth(c, k.slice(0, 7)) ? (k.endsWith('-a') ? Math.floor(B / 2) : B - Math.floor(B / 2)) : 0
  }
  const key = halfOf(now)
  const start = halfStart(key)
  const fund = fundFor(accounts, c.id)
  const spentIn = (k: string) => spentFor(c, fund, txs.filter((t) => t.date <= now && halfOf(t.date) === k))
  let carry = 0
  let movedOut = 0
  let plan = share(key)
  if (fund) {
    const into = (t: Transaction) => (t.type === 'transfer' && t.toAccountId === fund.id) || (t.type === 'income' && t.accountId === fund.id)
    const topUps = txs.filter((t) => into(t) && t.date <= now && topUpHalf(t.date) === key)
    const early = topUps.filter((t) => t.date < start).reduce((s, t) => s + t.amount, 0)
    carry = (computeBalances(accounts, txs, addDays(start, -1)).get(fund.id) ?? 0) - early
    plan = Math.max(plan, topUps.reduce((s, t) => s + t.amount, 0))
    movedOut = movedAfterPaid(c, fund, txs, start, now)
  } else {
    for (let k = splitStart(c, now), i = 0; k < key && i < 60; k = nextHalf(k), i++) if (inMonth(c, k.slice(0, 7))) carry += share(k) - spentIn(k)
  }
  const spent = spentIn(key)
  const budget = plan + carry
  return { key, spent, carry, budget, left: budget - spent - movedOut, movedOut }
}

/**
 * The day a month's split budgets are worked out on: today for the current month, and the last day for a past one, so it
 * stays as it was when it ended. Nothing for months to come, which are shown whole.
 */
function splitDay(month: string, now: string) {
  const current = now.slice(0, 7)
  return month === current ? now : month < current ? addDays(`${shiftMonth(month, 1)}-01`, -1) : undefined
}

/** Whether a budget was already split in halves in a month. */
const splitIn = (c: Category, month: string, now: string) => c.split === 'half' && !!c.budget && splitStart(c, now).slice(0, 7) <= month

/**
 * A month's budget lines with split budgets narrowed to the half we're in (a past month's second half), leftovers
 * carried over. `txs` is every transaction. Months to come, and ones before a budget was split, are shown whole.
 */
export function inHalves(lines: BudgetLine[], txs: Transaction[], accounts: Account[], month: string, now = today()): BudgetLine[] {
  const day = splitDay(month, now)
  if (!day) return lines
  return lines.map((l) => {
    if (!splitIn(l.c, month, now)) return l
    const h = halfBudget(l.c, txs, accounts, day)
    return { ...l, period: halfLabel(h.key), spent: h.spent, budget: Math.max(h.budget, 0), left: h.left, carry: h.carry, movedOut: h.movedOut }
  })
}

/**
 * Budget lines for a month (YYYY-MM), for expense categories that apply in it: ones with a monthly budget, and ones paid from a linked fund.
 * A linked fund rolls over by itself. With a monthly budget too, the month is measured against the budget,
 * so going over shows even while the fund still covers it; without one, what's in the fund is what's left.
 */
export function budgetLines(categories: Category[], spentBy: Map<number, number>, accounts: Account[], balances: Map<number, number>, month: string, monthTxs: Transaction[] = []): BudgetLine[] {
  const lines: BudgetLine[] = []
  for (const c of withBudgetsIn(categories, month)) {
    if (c.kind !== 'expense' || c.archived || !inMonth(c, month)) continue
    const fund = fundFor(accounts, c.id)
    const spent = spentFor(c, fund, monthTxs, spentBy)
    if (fund) {
      const fundLeft = balances.get(fund.id) ?? 0
      // Money moved out of the fund (e.g. what's left of a loan payment, sent to savings) is used up too.
      const movedOut = c.budget ? movedAfterPaid(c, fund, monthTxs, `${month}-01`, `${month}-31`) : 0
      if (c.budget) lines.push({ c, spent, budget: c.budget, left: c.budget - spent - movedOut, fund, fundLeft, movedOut })
      else lines.push({ c, spent, budget: Math.max(spent + fundLeft, 0), left: fundLeft, fund, fundLeft })
    } else if (c.budget) lines.push({ c, spent, budget: c.budget, left: c.budget - spent })
  }
  return lines
}

/**
 * Budget lines for a month's totals. A split budget has left what its half does (what's in its fund, not
 * budget that was never put in), plus the second half's share until that starts; its budget is that and what was used.
 */
export function forTotals(lines: BudgetLine[], txs: Transaction[] | undefined, accounts: Account[], month: string, now = today()): BudgetLine[] {
  const day = splitDay(month, now)
  if (!txs || !day) return lines
  return lines.map((l) => {
    if (!splitIn(l.c, month, now)) return l
    const h = halfBudget(l.c, txs, accounts, day)
    const left = h.left + (h.key.endsWith('-a') ? l.c.budget! - Math.floor(l.c.budget! / 2) : 0)
    return { ...l, left, budget: Math.max(left + l.spent + (l.movedOut ?? 0), 0) }
  })
}
