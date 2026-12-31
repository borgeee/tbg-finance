import { inMonth, withFullNames } from './categories'
import { useSyncExternalStore } from 'react'
import { db } from './db'
import { withBudgetsIn } from './monthBudget'
import { dueLabel, loadDueSoon, REMIND_DAYS } from './due'
import { currentMonth, monthRange, today } from './dates'
import { cardUse } from './cards'
import { budgetSpend, computeBalances } from './hooks'
import { formatMoney } from './money'
import { HALF, fundFor, halfBudget, spentFor } from './funds'
import { getCurrency } from './settings'
import { tell } from './ask'

const ENABLED = 'tbg.alerts.enabled'
const NOTIFY = 'tbg.alerts.notify'
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export const alertsEnabled = () => localStorage.getItem(ENABLED) !== '0'
export const phoneNotificationsOn = () => localStorage.getItem(NOTIFY) === '1' && 'Notification' in window && Notification.permission === 'granted'

export function setAlertsEnabled(on: boolean) {
  localStorage.setItem(ENABLED, on ? '1' : '0')
  emit()
}

/** Asks Android for notification permission. Returns the resulting state. */
export async function setPhoneNotifications(on: boolean): Promise<'on' | 'off' | 'denied' | 'unsupported'> {
  if (!on) {
    localStorage.setItem(NOTIFY, '0')
    emit()
    return 'off'
  }
  if (!('Notification' in window)) return 'unsupported'
  const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission
  localStorage.setItem(NOTIFY, permission === 'granted' ? '1' : '0')
  emit()
  return permission === 'granted' ? 'on' : 'denied'
}

export const useAlertSettings = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => {
        listeners.delete(cb)
      }
    },
    () => `${localStorage.getItem(ENABLED)}|${localStorage.getItem(NOTIFY)}|${'Notification' in window ? Notification.permission : 'na'}`,
  )

/** One popup for them all, so opening the app never means closing several. */
function tellAll(items: { title: string; text: string }[], heading: string) {
  if (items.length === 1) tell(items[0].title, items[0].text)
  else if (items.length) tell(heading, items.map((i) => `${i.title}\n${i.text}`).join('\n\n'))
}

async function notifyPhone(title: string, body: string, tag: string) {
  if (!phoneNotificationsOn()) return
  const options = { body, tag, icon: `${import.meta.env.BASE_URL}pwa-192x192.png`, badge: `${import.meta.env.BASE_URL}pwa-64x64.png` }
  const reg = await navigator.serviceWorker?.getRegistration()
  if (reg) await reg.showNotification(title, options)
  else new Notification(title, options)
}

/** When the app opens: reminds about unpaid bills 7, 3 and 1 days before they're due, on the day, and when they go past due, once each. */
export async function checkDueReminders() {
  const key = 'tbg.due.sent'
  const sent: string[] = JSON.parse(localStorage.getItem(key) ?? '[]')
  const bills: { title: string; text: string }[] = []
  for (const d of await loadDueSoon()) {
    // Once more when it goes past due.
    const step = d.days < 0 ? 'late' : Math.min(...REMIND_DAYS.filter((n) => n >= d.days))
    const id = `${d.c.id}:${d.date}:${step}`
    if (sent.includes(id)) continue
    sent.push(id)
    const title = `${d.c.icon} ${d.c.name}`
    const text = `${d.owed ? `${formatMoney(d.owed, getCurrency())} · ` : ''}${dueLabel(d)}`
    bills.push({ title, text })
    notifyPhone(title, text, `due-${d.c.id}`).catch(() => {})
  }
  localStorage.setItem(key, JSON.stringify(sent.slice(-100)))
  tellAll(bills, `${bills.length} bills to pay`)
}

/** How much of a card's limit is used when its alert comes. */
const CARD_LEVEL = 0.8
const CARDS_SENT = 'tbg.alerts.cards'

/** The cards that just reached 80% of their limit, trips' expenses included. Each is due once, until it's paid down below that. */
async function cardAlerts() {
  const accounts = await db.accounts.toArray()
  const cards = accounts.filter((a) => a.card && !a.archived && a.limit)
  const sent = new Set<number>(JSON.parse(localStorage.getItem(CARDS_SENT) ?? '[]'))
  const balances = cards.length ? computeBalances(accounts, await db.transactions.toArray()) : new Map<number, number>()
  const fmt = (c: number) => formatMoney(c, getCurrency())
  const due: { title: string; text: string }[] = []
  const reached: number[] = []
  for (const a of cards) {
    const { spent, available = 0 } = cardUse(a, balances.get(a.id) ?? 0)
    const limit = a.limit!
    if (spent < limit * CARD_LEVEL) continue
    reached.push(a.id)
    if (sent.has(a.id)) continue
    const title = available < 0 ? `${a.icon} ${a.name} is over its limit` : available === 0 ? `${a.icon} ${a.name} has reached its limit` : `${a.icon} ${a.name} is at ${Math.floor((spent / limit) * 100)}% of its limit`
    const text = available < 0 ? `${fmt(spent)} spent of ${fmt(limit)} (${fmt(-available)} over).` : `${fmt(available)} available of ${fmt(limit)}.`
    due.push({ title, text })
    notifyPhone(title, text, `card-${a.id}`).catch(() => {})
  }
  localStorage.setItem(CARDS_SENT, JSON.stringify(reached))
  return due
}

/** Checks only the cards' limits: for what doesn't count in a budget (a trip's expense, a payment to the card), and when the app opens. */
export async function checkCardAlerts() {
  if (!alertsEnabled()) return
  const due = await cardAlerts()
  tellAll(due, `${due.length} cards to check`)
}

/**
 * Alerts once per category per month when spending first reaches 80% and again at 100% of its budget.
 * Cards' limits are checked with them. Call after transactions are added or changed.
 */
export async function checkBudgetAlerts() {
  if (!alertsEnabled()) return
  const month = currentMonth()
  const [from, to] = monthRange(month)
  // A category paid from a fund is checked against its monthly budget too, even while the fund still covers it.
  const [categories, txs] = await Promise.all([db.categories.toArray(), db.transactions.where('date').between(from, to, true, true).toArray()])
  const spent = budgetSpend(txs)
  // Split budgets carry over what's left in their fund (or from earlier halves).
  const split = categories.some((c) => c.split === 'half')
  const [allTxs, accounts] = await Promise.all([split ? db.transactions.toArray() : txs, db.accounts.toArray()])
  const second = Number(today().slice(8)) > HALF
  const key = `tbg.alerts.sent.${month}`
  const sent = new Set<string>(JSON.parse(localStorage.getItem(key) ?? '[]'))
  const currency = getCurrency()
  const budgets: { title: string; text: string }[] = []
  const fmt = (c: number) => formatMoney(c, currency)

  for (const c of withFullNames(withBudgetsIn(categories, month))) {
    if (c.kind !== 'expense' || c.archived || !c.budget || !inMonth(c, month)) continue
    // A budget split in halves is checked against the half we're in, each half alerting once.
    const h = c.split === 'half' ? halfBudget(c, allTxs, accounts) : null
    // Its own expenses, and others paid from its fund.
    const s = h ? h.spent : spentFor(c, fundFor(accounts, c.id), txs, spent)
    const limit = h ? Math.max(h.budget, 0) : c.budget
    const id = !h ? `${c.id}` : `${c.id}:${second ? 'b' : 'a'}`
    const when = !h ? 'this month' : second ? `since the ${HALF + 1}th` : `from the 1st to the ${HALF}th`
    const level = s > 0 && s >= limit ? 100 : s >= limit * 0.8 && s > 0 ? 80 : 0
    if (!level || sent.has(`${id}:${level}`)) continue
    sent.add(`${id}:80`)
    if (level === 100) sent.add(`${id}:100`)
    const title = level === 100 ? `${c.icon} ${c.name} is over budget` : `${c.icon} ${c.name} is at ${Math.round((s / limit) * 100)}% of its budget`
    const body = level === 100 ? `${fmt(s)} spent of ${fmt(limit)} ${when} (${fmt(s - limit)} over).` : `${fmt(limit - s)} left of ${fmt(limit)} ${when}.`
    budgets.push({ title, text: body })
    notifyPhone(title, body, `budget-${c.id}`).catch(() => {})
  }
  localStorage.setItem(key, JSON.stringify([...sent]))
  const cards = await cardAlerts()
  tellAll([...budgets, ...cards], cards.length ? `${budgets.length + cards.length} alerts` : `${budgets.length} budgets to check`)
}
