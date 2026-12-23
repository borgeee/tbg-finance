import { useLiveQuery } from 'dexie-react-hooks'
import { db, removeRecord, type Account, type Transaction, type Trip, type TripPart, type TripTopUp } from './db'
import { addDays, parseISODate, shiftMonth, today } from './dates'
import { HALF } from './funds'
import { stillOwes } from './payBack'

export const TRIP_ICONS = ['✈️', '🚗', '🚌', '🚢', '🏖️', '⛰️']
export const tripIcon = (t: Pick<Trip, 'icon'>) => t.icon || TRIP_ICONS[0]
/** Days after a trip its expenses can still be added, for ones you forgot. */
const LATE = 14

export const useTrips = () => useLiveQuery(async () => sortTrips(await db.trips.toArray()), [])
export const useTripTransactions = () => useLiveQuery(() => db.transactions.filter((t) => t.tripId !== undefined && t.type === 'expense').toArray(), [])

/** Soonest first. */
export const sortTrips = (trips: Trip[]) => [...trips].sort((a, b) => a.start.localeCompare(b.start) || a.id - b.id)
export const isPast = (t: Trip, now = today()) => t.end < now

/**
 * The trips to show for a month (YYYY-MM). This month: every trip that hasn't ended, so the next ones can be planned.
 * Any other month: the ones with travel dates in it. `past` had ended by then; trips after that month are left out.
 */
export function tripsIn(trips: Trip[], month: string, now = today()) {
  const thisMonth = month === now.slice(0, 7)
  const shown = trips.filter((t) => (thisMonth ? !isPast(t, now) : t.start <= `${month}-31` && t.end >= `${month}-01`))
  return { shown, past: trips.filter((t) => isPast(t, thisMonth ? now : `${month}-01`)) }
}

/** Trips an expense on `date` can go on: now or coming up, ones just finished, one on that date, and the one it's already on. */
export const tripChoices = (trips: Trip[], date: string, keep?: number, now = today()) =>
  trips.filter((t) => t.id === keep || t.end >= addDays(now, -LATE) || (date >= t.start && date <= t.end))

/** "Feb 12 – 15", "Feb 27 – Mar 2", or with the year when it isn't this one: "Feb 12 – 15, 2027". */
export function tripDates({ start, end }: Pick<Trip, 'start' | 'end'>, now = today()) {
  const show = (iso: string, o: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) => parseISODate(iso).toLocaleDateString('en-US', o)
  const year = end.slice(0, 4) !== now.slice(0, 4) || start.slice(0, 4) !== now.slice(0, 4) ? `, ${end.slice(0, 4)}` : ''
  if (start === end) return `${show(start)}${year}`
  if (start.slice(0, 4) !== end.slice(0, 4)) return `${show(start)}, ${start.slice(0, 4)} – ${show(end)}${year}`
  return `${show(start)} – ${start.slice(0, 7) === end.slice(0, 7) ? Number(end.slice(8)) : show(end)}${year}`
}

export interface PartState {
  /** Undefined for "Other": what no part covers. */
  part?: TripPart
  name: string
  budget: number
  spent: number
}

export interface Saving {
  fund: Account
  /** What's in the fund now. */
  inFund: number
  /** Top-ups from your other accounts that it hasn't paid back. */
  lent: number
  /** What the fund still needs before the trip (0 when it's ready). */
  short: number
  /** What to put in each month, from next month until the last payday before the trip. */
  perMonth: number
  /** Months left to put it in; 0 when that's only now. */
  months: number
}

export interface TripState {
  spent: number
  left: number
  /** Its parts, then "Other" for the rest of the budget and expenses without a part. Empty when it isn't split. */
  parts: PartState[]
  saving?: Saving
}

const monthsApart = (from: string, to: string) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7))
const total = (txs: { amount: number }[]) => txs.reduce((s, t) => s + t.amount, 0)

/** How a trip is doing. `txs` are trip expenses (any trip's); `loans` what accounts owe each other, for what the trip's fund has yet to pay back. */
export function tripState(trip: Trip, txs: Transaction[], money?: { accounts: Account[]; balances: Map<number, number>; loans: Transaction[] }, now = today()): TripState {
  const mine = txs.filter((t) => t.type === 'expense' && t.tripId === trip.id)
  const spent = total(mine)
  const left = trip.budget - spent
  const known = trip.parts ?? []
  const parts: PartState[] = known.map((p) => ({ part: p, name: p.name, budget: p.amount, spent: total(mine.filter((t) => t.tripPart === p.key)) }))
  if (known.length) {
    const rest = trip.budget - total(known)
    const loose = total(mine.filter((t) => !known.some((p) => p.key === t.tripPart)))
    if (rest > 0 || loose > 0) parts.push({ name: 'Other', budget: Math.max(rest, 0), spent: loose })
  }
  const fund = money?.accounts.find((a) => a.id === trip.fundId)
  if (!money || !fund || isPast(trip, now)) return { spent, left, parts }
  const inFund = money.balances.get(fund.id) ?? 0
  // Still to be spent, and what the fund has to pay back to accounts that paid for it. Money it was lent is there to spend.
  const owes = stillOwes(money.loans, fund.id, now)
  const short = Math.max(Math.max(left, 0) + owes.expenses - inFund, 0)
  // Top-ups come on paydays (the 15th and the last day), so a trip early in a month is saved for by the month before.
  const last = Number(trip.start.slice(8)) > HALF ? trip.start.slice(0, 7) : shiftMonth(trip.start.slice(0, 7), -1)
  const months = Math.max(monthsApart(now.slice(0, 7), last), 0)
  return { spent, left, parts, saving: { fund, inFund, lent: owes.lent, short, perMonth: Math.ceil(short / Math.max(months, 1)), months } }
}

/**
 * Adds, changes or (without `topUp`) deletes money from outside the app in a trip's fund. The fund's starting balance
 * follows, so it's there to spend without counting as income.
 */
export async function saveOutside(tripId: number, fundUid: string, topUp: Omit<TripTopUp, 'fundUid'> | undefined, key?: string) {
  await db.transaction('rw', db.trips, db.accounts, async () => {
    const trip = await db.trips.get(tripId)
    const fund = await db.accounts.where('uid').equals(fundUid).first()
    if (!trip) return
    const old = (trip.topUps ?? []).find((u) => u.key === key)
    const rest = (trip.topUps ?? []).filter((u) => u !== old)
    const topUps = topUp ? [...rest, { ...topUp, fundUid }] : rest
    await db.trips.update(tripId, { topUps: topUps.length ? topUps : undefined })
    if (!fund) return
    const held = { ...fund.topUps }
    const before = (old && held[old.key]) ?? 0
    if (old) delete held[old.key]
    if (topUp) held[topUp.key] = topUp.amount
    await db.accounts.update(fund.id, { openingBalance: (fund.openingBalance ?? 0) + (topUp?.amount ?? 0) - before, topUps: held })
  })
}

/** Whether top-ups from when they raised the trip's budget, or money missing from a fund, are still to be put right. */
export const needsConverting = (trips: Trip[], accounts: Account[]) =>
  trips.some((t) => t.topUps?.some((u) => !u.fundUid || accounts.some((a) => a.uid === u.fundUid && a.topUps?.[u.key] === undefined)))

/**
 * Top-ups used to raise the trip's budget only. The budget keeps what they added, and their money goes in the trip's fund
 * (unless a transfer already put it there). Each phone may do this on its own: the records count as barely newer than
 * before, so both get the same result and a real change made since on another phone still wins. When that brings back an
 * older trip or fund, this runs again, and the fund's own list keeps money from being added twice or left out.
 */
export async function convertTopUps() {
  await db.transaction('rw', db.trips, db.accounts, async () => {
    for (const trip of await db.trips.toArray()) {
      if (!trip.topUps?.length) continue
      const old = trip.topUps.filter((u) => !u.fundUid)
      let topUps = trip.topUps
      if (old.length) {
        const fund = trip.fundId !== undefined ? await db.accounts.get(trip.fundId) : undefined
        const outside = fund ? old.filter((u) => !u.transferUid) : []
        topUps = [...topUps.filter((u) => u.fundUid), ...outside.map(({ key, date, amount, note }) => ({ key, date, amount, ...(note ? { note } : {}), fundUid: fund!.uid! }))]
        const parts = trip.parts?.map((p) => ({ ...p, amount: p.amount + total(old.filter((u) => u.part === p.key)) }))
        await db.trips.update(trip.id, { budget: trip.budget + total(old), ...(parts ? { parts } : {}), topUps: topUps.length ? topUps : undefined, updatedAt: (trip.updatedAt ?? 0) + 1 })
      }
      for (const uid of new Set(topUps.map((u) => u.fundUid!))) {
        const fund = await db.accounts.where('uid').equals(uid).first()
        const missing = topUps.filter((u) => u.fundUid === uid && fund?.topUps?.[u.key] === undefined)
        if (!fund || !missing.length) continue
        await db.accounts.update(fund.id, {
          openingBalance: (fund.openingBalance ?? 0) + total(missing),
          topUps: { ...fund.topUps, ...Object.fromEntries(missing.map((u) => [u.key, u.amount])) },
          updatedAt: (fund.updatedAt ?? 0) + 1,
        })
      }
    }
  })
}

/** Deletes a trip. Its expenses stay, and count in the monthly budgets again. */
export async function removeTrip(id: number) {
  await db.transaction('rw', db.trips, db.transactions, db.deletions, async () => {
    await db.transactions.filter((t) => t.tripId === id).modify({ tripId: undefined, tripPart: undefined })
    await removeRecord('trips', id)
  })
}
