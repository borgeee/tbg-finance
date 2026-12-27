import { useLiveQuery } from 'dexie-react-hooks'
import { db, newUid, removeRecord, type Account, type Transaction, type Trip, type TripPart, type TripTopUp } from './db'
import { addDays, parseISODate, shiftMonth, today } from './dates'
import { HALF, externalIn, postable, startBalance } from './funds'
import { accountDelta } from './hooks'
import { paidBackFor, stillOwes } from './payBack'

/** Days after a trip its expenses can still be added, for ones you forgot. */
const LATE = 14

export const useTrips = () => useLiveQuery(async () => sortTrips(await db.trips.toArray()), [])
/** Every trip's expenses, and the transfers in or out of their account that are for a trip. */
export const useTripTransactions = () => useLiveQuery(() => db.transactions.filter((t) => t.tripId !== undefined).toArray(), [])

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
  /** What's in the fund now for this trip. */
  inFund: number
  /** What it still has to pay back to your other accounts for expenses they paid. */
  owes: number
  /** What's in the fund and isn't owed to an account that paid an expense (below zero when more is owed). */
  free: number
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

export interface TripMoney {
  accounts: Account[]
  balances: Map<number, number>
  loans: Transaction[]
  trips: Trip[]
}

/** Whether the account's own start balance, and money in or out that isn't for another trip, is this trip's. */
export const ownsStart = (trip: Trip, fund: Account) => !!fund.startTrip && fund.startTrip === trip.uid

/** The account every trip uses: the one the latest trip uses, or else the one named Trip. */
export function tripAccount(trips: Trip[], accounts: Account[]) {
  const ok = postable(accounts).filter((a) => !a.card)
  for (const t of sortTrips(trips).reverse()) {
    const used = ok.find((a) => a.id === t.fundId)
    if (used) return used
  }
  return ok.find((a) => /^trips?$/i.test(a.name.trim())) ?? ok.find((a) => /trip|travel/i.test(a.name))
}

/** A trip's own part of the account trips share. The parts add up to the account's balance. `txs` as in tripState. */
export function inFundOf(trip: Trip, fund: Account, txs: Transaction[], { balances, loans, trips }: TripMoney, now = today()) {
  const part = (t: Trip) =>
    total((t.topUps ?? []).filter((u) => u.fundUid === fund.uid)) +
    txs.reduce((s, x) => (x.tripId === t.id && x.date <= now ? s + accountDelta(x, fund.id) : s), 0) -
    paidBackFor(loans, fund.id, t.id, now)
  if (!ownsStart(trip, fund)) return part(trip)
  return (balances.get(fund.id) ?? 0) - trips.reduce((s, t) => (t.id === trip.id ? s : s + part(t)), 0)
}

/** Whether money in or out of the fund, or owed by it, is this trip's. */
export const isTripsOwn = (trip: Trip, fund: Account, trips: Trip[]) => (t: Pick<Transaction, 'tripId'>) =>
  t.tripId === trip.id || (ownsStart(trip, fund) && !trips.some((x) => x.id === t.tripId))

/** How a trip is doing. `txs` are trips' transactions (any trip's); `loans` what accounts owe each other, for what the trip's fund has yet to pay back. */
export function tripState(trip: Trip, txs: Transaction[], money?: TripMoney, now = today()): TripState {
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
  const inFund = inFundOf(trip, fund, txs, money, now)
  // Still to be spent, and what the fund has to pay back to accounts that paid for it. Money it was lent is there to spend.
  const owes = stillOwes(money.loans, fund.id, now, isTripsOwn(trip, fund, money.trips))
  const short = Math.max(Math.max(left, 0) + owes.expenses - inFund, 0)
  // Top-ups come on paydays (the 15th and the last day), so a trip early in a month is saved for by the month before.
  const last = Number(trip.start.slice(8)) > HALF ? trip.start.slice(0, 7) : shiftMonth(trip.start.slice(0, 7), -1)
  const months = Math.max(monthsApart(now.slice(0, 7), last), 0)
  return { spent, left, parts, saving: { fund, inFund, owes: owes.expenses, free: inFund - owes.expenses, lent: owes.lent, short, perMonth: Math.ceil(short / Math.max(months, 1)), months } }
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

/** What a trip started with, in cents. */
export const startAmount = (trip: Trip, fund: Account) => (ownsStart(trip, fund) ? (startBalance(fund) ?? 0) : (trip.topUps?.find((u) => u.start && u.fundUid === fund.uid)?.amount ?? 0))

/** Adds or changes a trip. `startWith` is its start amount, when that changed. */
export async function saveTrip(data: Omit<Trip, 'id'>, id?: number, startWith?: number) {
  // Trips from before start amounts get their account's money first.
  await convertTopUps()
  return db.transaction('rw', db.trips, db.accounts, async () => {
    if (id === undefined) id = (await db.trips.add(data as Trip)) as number
    else await db.trips.update(id, data)
    const fund = data.fundId !== undefined ? await db.accounts.get(data.fundId) : undefined
    if (!fund) return id
    // The first trip here: what was in the account already isn't the trip's.
    if (fund.startTrip === undefined) await db.accounts.update(fund.id, { startTrip: '' })
    if (startWith === undefined) return id
    const trip = (await db.trips.get(id))!
    if (ownsStart(trip, fund)) await db.accounts.update(fund.id, { openingBalance: startWith + externalIn(fund) })
    else {
      const old = trip.topUps?.find((u) => u.start && u.fundUid === fund.uid)
      if (old || startWith > 0) await saveOutside(id, fund.uid!, startWith > 0 ? { key: old?.key ?? newUid(), date: old?.date ?? today(), amount: startWith, start: true } : undefined, old?.key)
    }
    return id
  })
}

const noAccount = (t: Trip, accounts: Account[], now: string) => !isPast(t, now) && !accounts.some((a) => a.id === t.fundId)
const unclaimed = (a: Account, trips: Trip[]) => a.startTrip === undefined && trips.some((t) => t.fundId === a.id)

/** Whether trips from an older version of the app are still to be put right (see convertTopUps). */
export const needsConverting = (trips: Trip[], accounts: Account[]) =>
  trips.some((t) => t.topUps?.some((u) => !u.fundUid || accounts.some((a) => a.uid === u.fundUid && a.topUps?.[u.key] === undefined))) ||
  accounts.some((a) => unclaimed(a, trips)) ||
  (trips.some((t) => noAccount(t, accounts, today())) && !!tripAccount(trips, accounts))

/**
 * Top-ups used to raise the trip's budget only. The budget keeps what they added, and their money goes in the trip's fund
 * (unless a transfer already put it there). Each phone may do this on its own: the records count as barely newer than
 * before, so both get the same result and a real change made since on another phone still wins. When that brings back an
 * older trip or fund, this runs again, and the fund's own list keeps money from being added twice or left out.
 *
 * Also from before trips shared one account: the money already in it goes to the trip that was using it, and trips without
 * an account get it.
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
    const trips = sortTrips(await db.trips.toArray())
    const accounts = await db.accounts.toArray()
    const claim = async () => {
      for (const a of accounts.filter((a) => unclaimed(a, trips))) {
        const mine = trips.filter((t) => t.fundId === a.id)
        const owner = mine.find((t) => t.topUps?.length) ?? mine.find((t) => !isPast(t)) ?? mine[0]
        a.startTrip = owner.uid
        await db.accounts.update(a.id, { startTrip: owner.uid, updatedAt: (a.updatedAt ?? 0) + 1 })
      }
    }
    await claim()
    const shared = tripAccount(trips, accounts)
    if (!shared) return
    for (const t of trips.filter((t) => noAccount(t, accounts, today()))) {
      t.fundId = shared.id
      await db.trips.update(t.id, { fundId: shared.id, updatedAt: (t.updatedAt ?? 0) + 1 })
    }
    await claim()
  })
}

/** Money from outside the app that leaves the account when the trip is deleted: only while the trip's money is untouched. */
export const outsideToRemove = (trip: Trip, fund: Account | undefined, txs: Transaction[]) =>
  !fund || ownsStart(trip, fund) || txs.some((t) => t.tripId === trip.id) ? [] : (trip.topUps ?? []).filter((u) => u.fundUid === fund.uid)

/** Deletes a trip. Its expenses stay, and count in the monthly budgets again. */
export async function removeTrip(id: number) {
  await db.transaction('rw', db.trips, db.transactions, db.accounts, db.deletions, async () => {
    const trip = await db.trips.get(id)
    const fund = trip?.fundId !== undefined ? await db.accounts.get(trip.fundId) : undefined
    if (trip && fund) for (const u of outsideToRemove(trip, fund, await db.transactions.filter((t) => t.tripId === id).toArray())) await saveOutside(id, fund.uid!, undefined, u.key)
    await db.transactions.filter((t) => t.tripId === id).modify({ tripId: undefined, tripPart: undefined })
    await removeRecord('trips', id)
  })
}
