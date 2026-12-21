import type { Account, Category, Transaction } from './db'
import { isGuiltFree } from './guiltFree'
import { fundFor } from './funds'
import { computeBalances } from './hooks'
import { today } from './dates'
import { formatMoney } from './money'

/** The fund that holds money set aside for paying a card. */
export const payFundOf = (accounts: Account[], cardId: number) => accounts.find((a) => a.holdsFor === cardId && !a.archived)

/** The card a bill (its category) is for, if any. */
export const cardForBill = (accounts: Account[], categoryId: number) => accounts.find((a) => a.card && !a.archived && a.categoryId === categoryId)

/** Where a card purchase's money comes from unless you pick: the category's fund, or guilt-free money for categories under Guilt-free. */
export function defaultAside(categoryId: number | undefined, categories: Category[], accounts: Account[], options: Account[]): number | undefined {
  const c = categories.find((x) => x.id === categoryId)
  if (!c) return undefined
  const parent = categories.find((x) => x.id === c.parentId)
  const ok = (a?: Account) => (a && options.some((o) => o.id === a.id) ? a.id : undefined)
  const fund = ok(fundFor(accounts, c.id)) ?? (parent && ok(fundFor(accounts, parent.id)))
  if (fund !== undefined) return fund
  if (![c, parent].some((x) => x && /guilt/i.test(x.name))) return undefined
  const banks = new Map(accounts.map((a) => [a.id, a]))
  return options.find((a) => isGuiltFree(a) || (a.parentId !== undefined && isGuiltFree(banks.get(a.parentId) ?? a)))?.id
}

/** What you owe on a card now, in cents (0 when nothing's owed). */
export const owedOn = (card: Account, txs: Transaction[], upTo = today()) => Math.max(0, -(computeBalances([card], txs, upTo).get(card.id) ?? 0))

/** Payments made to a card. */
export const paymentsTo = (card: Account, txs: Transaction[]) => txs.filter((t) => t.type === 'transfer' && t.toAccountId === card.id)

/** What a card's bill comes to: for a past due date, what was owed that day less what's been paid since. */
export function billAmount(card: Account, date: string, txs: Transaction[], now = today()) {
  if (date >= now) return owedOn(card, txs, now)
  const since = paymentsTo(card, txs).filter((t) => t.date > date && t.date <= now).reduce((s, t) => s + t.amount, 0)
  return Math.max(0, owedOn(card, txs, date) - since)
}

/** "₱1,000.00 of ₱15,000.00 used", or what's owed when the card has no limit. */
export function cardUse(card: Account, balance: number, currency: string) {
  const owed = Math.max(0, -balance)
  return card.limit ? `${formatMoney(owed, currency)} of ${formatMoney(card.limit, currency)} used` : owed ? `You owe ${formatMoney(owed, currency)}` : 'Nothing owed'
}
