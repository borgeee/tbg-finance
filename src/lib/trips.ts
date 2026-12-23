import { useLiveQuery } from 'dexie-react-hooks'
import { db, removeRecord, type Account, type Transaction, type Trip, type TripPart, type TripTopUp } from './db'
import { addDays, parseISODate, shiftMonth, today } from './dates'
import { HALF } from './funds'
import { allOwed } from './payBack'

export const TRIP_ICONS = ['✈️', '🚗', '🚌', '🚢', '🏖️', '⛰️']
export const tripIcon = (t: Pick<Trip, 'icon'>) => t.icon || TRIP_ICONS[0]
/** Days after a trip its expenses can still be added, for ones you forgot. */
const LATE = 14

export const useTrips = () => useLiveQuery(async () => sortTrips(await db.trips.toArray()), [])
export const useTripTransactions = () => useLiveQuery(() => db.transactions.filter((t) => t.tripId !== undefined && t.type === 'expense').toArray(), [])

/** Soonest first. */
export const sortTrips = (trips: Trip[]) => [...trips].sort((a, b) => a.start.localeCompare(b.start) || a.id - b.id)
export const isPast = (t: Trip, now = today()) => t.end < now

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
  /** With its top-ups. */
  budget: number
  spent: number
}

export interface Saving {
  fund: Account
  /** What's in the fund now. */
  inFund: number
  /** What the fund still needs before the trip (0 when it's ready). */
  short: number
  /** What to put in each month, from next month until the last payday before the trip. */
  perMonth: number
  /** Months left to put it in; 0 when that's only now. */
  months: number
}

export interface TripState {
  /** The initial budget and every top-up. */
  budget: number
  toppedUp: number
  spent: number
  left: number
  /** Its parts, then "Other" for the rest of the budget and expenses without a part. Empty when it isn't split. */
  parts: PartState[]
  saving?: Saving
}

const monthsApart = (from: string, to: string) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7))
const total = (txs: { amount: number }[]) => txs.reduce((s, t) => s + t.amount, 0)

/** Top-ups for the trip as a whole: not for one of its parts (or for one that's gone). */
export const looseTopUps = (topUps: TripTopUp[] | undefined, parts: { key: string }[]) => total((topUps ?? []).filter((u) => !parts.some((p) => p.key === u.part)))

/** How a trip is doing. `txs` are trip expenses (any trip's); `loans` what accounts owe each other, for what the trip's fund has yet to pay back. */
export function tripState(trip: Trip, txs: Transaction[], money?: { accounts: Account[]; balances: Map<number, number>; loans: Transaction[] }, now = today()): TripState {
  const mine = txs.filter((t) => t.type === 'expense' && t.tripId === trip.id)
  const spent = total(mine)
  const toppedUp = total(trip.topUps ?? [])
  const budget = trip.budget + toppedUp
  const left = budget - spent
  const known = trip.parts ?? []
  const parts: PartState[] = known.map((p) => ({ part: p, name: p.name, budget: p.amount + total((trip.topUps ?? []).filter((u) => u.part === p.key)), spent: total(mine.filter((t) => t.tripPart === p.key)) }))
  if (known.length) {
    const rest = trip.budget + looseTopUps(trip.topUps, known) - total(known)
    const loose = total(mine.filter((t) => !known.some((p) => p.key === t.tripPart)))
    if (rest > 0 || loose > 0) parts.push({ name: 'Other', budget: Math.max(rest, 0), spent: loose })
  }
  const fund = money?.accounts.find((a) => a.id === trip.fundId)
  if (!money || !fund || isPast(trip, now)) return { budget, toppedUp, spent, left, parts }
  const inFund = money.balances.get(fund.id) ?? 0
  // Still to be spent, and what the fund has to pay back to accounts that paid for it.
  const owed = allOwed(money.loans, money.accounts).filter((o) => o.by.id === fund.id).reduce((s, o) => s + o.amount, 0)
  const short = Math.max(Math.max(left, 0) + owed - inFund, 0)
  // Top-ups come on paydays (the 15th and the last day), so a trip early in a month is saved for by the month before.
  const last = Number(trip.start.slice(8)) > HALF ? trip.start.slice(0, 7) : shiftMonth(trip.start.slice(0, 7), -1)
  const months = Math.max(monthsApart(now.slice(0, 7), last), 0)
  return { budget, toppedUp, spent, left, parts, saving: { fund, inFund, short, perMonth: Math.ceil(short / Math.max(months, 1)), months } }
}

/** Deletes a trip. Its expenses stay, and count in the monthly budgets again. */
export async function removeTrip(id: number) {
  await db.transaction('rw', db.trips, db.transactions, db.deletions, async () => {
    await db.transactions.filter((t) => t.tripId === id).modify({ tripId: undefined, tripPart: undefined })
    await removeRecord('trips', id)
  })
}
