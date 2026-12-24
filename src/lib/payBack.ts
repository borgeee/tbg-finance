import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Account, type Transaction } from './db'
import { today } from './dates'

export interface Owed {
  /** The fund that should pay: the money for that category was here all along. */
  by: Account
  /** The fund the expense was actually paid from, or that lent the money. */
  to: Account
  amount: number
}

type Tx = Pick<Transaction, 'type' | 'amount' | 'accountId' | 'toAccountId' | 'owedBy' | 'payback' | 'paybackFor' | 'date'>

/** Every expense or top-up that another account should pay back, and every transfer that paid some back. */
export const useLoans = () => useLiveQuery(() => db.transactions.filter((t) => t.owedBy !== undefined || !!t.payback).toArray(), [])

/** Whose debt a payback transfer cleared. */
const debtor = (t: Tx) => t.paybackFor ?? t.accountId

/** What one account still owes another, in cents, as of today. */
export function owedBetween(txs: Tx[], by: number, to: number, now = today()) {
  let sum = 0
  for (const t of txs) {
    if (t.date > now) continue
    if (t.owedBy === by && t.accountId === to) sum += t.amount
    if (t.type === 'transfer' && t.payback && debtor(t) === by && t.toAccountId === to) sum -= t.payback
  }
  return Math.max(0, sum)
}

/** Everything still to be paid back between your accounts, biggest first. */
export function allOwed(txs: Tx[], accounts: Account[]): Owed[] {
  const accMap = new Map(accounts.map((a) => [a.id, a]))
  const pairs = new Map<string, Owed>()
  for (const t of txs) {
    if (t.owedBy === undefined) continue
    const by = accMap.get(t.owedBy)
    const to = accMap.get(t.accountId)
    const key = `${t.owedBy}|${t.accountId}`
    if (by && to && !pairs.has(key)) pairs.set(key, { by, to, amount: owedBetween(txs, by.id, to.id) })
  }
  return [...pairs.values()].filter((o) => o.amount > 0).sort((a, b) => b.amount - a.amount)
}

/**
 * Matches paybacks to what's owed, oldest first. Gives what's still owed on each expense or top-up, and `onPaid` hears of
 * each part paid. Every expense is included, with 0 left once it's paid back.
 */
function settle(loans: Transaction[], now: string, onPaid?: (expense: Transaction, payback: Transaction, part: number) => void) {
  const inOrder = loans.filter((t) => t.date <= now).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
  const open = inOrder.filter((t) => t.owedBy !== undefined).map((t) => ({ t, left: t.amount }))
  for (const p of inOrder) {
    if (p.type !== 'transfer' || !p.payback) continue
    let left = p.payback
    for (const e of open) {
      if (left <= 0) break
      if (e.t.owedBy !== debtor(p) || e.t.accountId !== p.toAccountId) continue
      const part = Math.min(left, e.left)
      e.left -= part
      left -= part
      if (part > 0) onPaid?.(e.t, p, part)
    }
  }
  return open
}

/** What a fund still owes: to accounts that paid its expenses, and for money it was lent. */
export function stillOwes(loans: Transaction[], by: number, now = today(), only: (t: Transaction) => boolean = () => true) {
  const owed = { expenses: 0, lent: 0 }
  for (const { t, left } of settle(loans, now)) if (t.owedBy === by && only(t)) owed[t.type === 'expense' ? 'expenses' : 'lent'] += left
  return owed
}

/** What a fund has paid back itself for one trip's expenses and top-ups. */
export function paidBackFor(loans: Transaction[], by: number, tripId: number, now = today()) {
  let sum = 0
  settle(loans, now, (e, p, part) => {
    if (e.owedBy === by && e.tripId === tripId && p.accountId === by) sum += part
  })
  return sum
}

/** Expenses and top-ups not fully paid back yet, newest first. */
export const unpaidLoans = (loans: Transaction[], now = today()) =>
  settle(loans, now)
    .filter((e) => e.left > 0)
    .map((e) => e.t)
    .reverse()

/**
 * How much of each expense an account outside `free` paid back on behalf of one inside it, by expense id.
 * That part wasn't paid with guilt-free money in the end.
 */
export function coveredByOthers(loans: Transaction[], free: Set<number>, now = today()): Map<number, number> {
  const covered = new Map<number, number>()
  settle(loans, now, (e, p, part) => {
    if (free.has(e.owedBy!) && !free.has(p.accountId)) covered.set(e.id, (covered.get(e.id) ?? 0) + part)
  })
  return covered
}
