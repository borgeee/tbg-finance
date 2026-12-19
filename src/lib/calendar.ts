/**
 * Due date reminders in Google Calendar (optional, needs Google Drive sync).
 *
 * The app makes its own "TBG Finance" calendar, the only one its permission (`calendar.app.created`) lets it
 * see. Each bill is one monthly event with a notification 7, 3 and 1 days before and on the day. When a
 * month is paid, only that month's occurrence is cancelled, so its remaining notifications stop.
 * Runs at the end of each sync. Everything is worked out from the app's data, so running it twice is harmless.
 */
import { db, type Category } from './db'
import { addDays, shiftMonth, today } from './dates'
import { dueDateIn, isSettled, ordinal, REMIND_DAYS } from './due'
import { GoogleError, googleApi, hasCalendarAccess } from './google'

const API = 'https://www.googleapis.com/calendar/v3/calendars'
const STATE = 'tbg.cal.state'
const ERROR = 'tbg.cal.error'

/** Shared between devices through the sync file; the newest wins. */
export interface CalendarState {
  on: boolean
  /** The app's calendar, once created. */
  id?: string
  at: number
}

export function calendarState(): CalendarState {
  try {
    return JSON.parse(localStorage.getItem(STATE) ?? 'null') ?? { on: false, at: 0 }
  } catch {
    return { on: false, at: 0 }
  }
}
export const setCalendarState = (s: CalendarState) => localStorage.setItem(STATE, JSON.stringify(s))
export const calendarError = () => localStorage.getItem(ERROR) ?? ''
export const setCalendarError = (e: string) => (e ? localStorage.setItem(ERROR, e) : localStorage.removeItem(ERROR))
export function resetCalendar() {
  localStorage.removeItem(STATE)
  localStorage.removeItem(ERROR)
}

const gone = (e: unknown) => e instanceof GoogleError && (e.status === 404 || e.status === 410)
const call = async (path: string, method = 'GET', body?: unknown) => {
  const res = await googleApi(`${API}${path}`, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) }, 'Google Calendar')
  return res.status === 204 ? null : res.json()
}
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** Makes sure the app's calendar exists, creating it if needed. */
export async function ensureCalendar() {
  const s = calendarState()
  if (!s.on || !hasCalendarAccess()) return
  if (s.id) {
    try {
      await call(`/${encodeURIComponent(s.id)}`)
      return
    } catch (e) {
      if (!gone(e)) throw e
    }
  }
  const cal = await call('', 'POST', { summary: 'TBG Finance', description: 'Bill reminders from the TBG Finance app.', timeZone: timeZone() })
  setCalendarState({ on: true, id: cal.id, at: Date.now() })
}

/** Deletes the app's calendar and every reminder in it. */
export async function deleteCalendar() {
  const { id } = calendarState()
  if (!id) return
  try {
    await call(`/${encodeURIComponent(id)}`, 'DELETE')
  } catch (e) {
    if (!gone(e)) throw e
  }
}

interface GEvent {
  id: string
  status?: string
  recurringEventId?: string
  originalStartTime?: { dateTime?: string; date?: string }
  extendedProperties?: { private?: Record<string, string> }
}

/** The same id on every device, in the characters Google allows (a-v, 0-9). */
export const eventId = (uid: string) => `tbg${[...new TextEncoder().encode(uid)].map((b) => b.toString(16).padStart(2, '0')).join('')}`

function eventFor(c: Category, sig: string) {
  const day = c.dueDay!
  const month = today().slice(0, 7)
  const start = dueDateIn(month, day) >= today() ? dueDateIn(month, day) : dueDateIn(shiftMonth(month, 1), day)
  // The 29th–31st fall on the last day of shorter months, as in the app.
  const days = Array.from({ length: Math.max(day - 27, 1) }, (_, i) => day - i).reverse()
  return {
    id: eventId(c.uid!),
    status: 'confirmed',
    summary: `${c.icon} ${c.name} is due on the ${ordinal(day)}`,
    description: 'From TBG Finance. Mark it paid or record the expense in the app to stop this month’s reminders.',
    start: { dateTime: `${start}T09:00:00`, timeZone: timeZone() },
    end: { dateTime: `${start}T09:15:00`, timeZone: timeZone() },
    recurrence: [`RRULE:FREQ=MONTHLY;BYMONTHDAY=${days.join(',')}${days.length > 1 ? ';BYSETPOS=-1' : ''}`],
    transparency: 'transparent',
    reminders: { useDefault: false, overrides: REMIND_DAYS.map((d) => ({ method: 'popup', minutes: d * 24 * 60 })) },
    extendedProperties: { private: { app: 'tbg', sig, cleared: '' } },
  }
}

/** Brings the calendar in line with the app: adds, updates and removes bills, and clears paid months. */
export async function syncCalendar() {
  const s = calendarState()
  if (!s.on || !s.id || !hasCalendarAccess()) return
  const base = `/${encodeURIComponent(s.id)}/events`
  const now = today()
  const [categories, txs] = await Promise.all([
    db.categories.toArray(),
    db.transactions.where('date').between(addDays(now, -31), addDays(now, 75), true, true).toArray(),
  ])

  const items: GEvent[] = []
  for (let page = ''; ; ) {
    const r = await call(`${base}?maxResults=2500${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`)
    items.push(...(r.items ?? []))
    if (!(page = r.nextPageToken ?? '')) break
  }
  const ours = new Map(items.filter((e) => !e.recurringEventId && e.extendedProperties?.private?.app === 'tbg').map((e) => [e.id, e]))

  for (const c of categories) {
    if (!c.dueDay || c.archived || !c.uid) continue
    const id = eventId(c.uid)
    const sig = `1|${c.icon}|${c.name}|${c.dueDay}`
    let cleared = ours.get(id)?.extendedProperties?.private?.cleared ?? ''
    if (ours.get(id)?.extendedProperties?.private?.sig !== sig) {
      const event = eventFor(c, sig)
      if (ours.has(id)) await call(`${base}/${id}`, 'PUT', event)
      else
        try {
          await call(base, 'POST', event)
        } catch (e) {
          // It existed before and was deleted: bring it back.
          if (!(e instanceof GoogleError && e.status === 409)) throw e
          await call(`${base}/${id}`, 'PUT', event)
        }
      cleared = ''
    }
    ours.delete(id)

    // The next due date: stop its reminders once paid, or bring them back if that payment was removed.
    const month = now.slice(0, 7)
    const next = dueDateIn(month, c.dueDay) >= now ? dueDateIn(month, c.dueDay) : dueDateIn(shiftMonth(month, 1), c.dueDay)
    const paid = isSettled(c, next, categories, txs)
    if (paid === (cleared === next)) continue
    const from = new Date(`${next}T00:00:00`).toISOString()
    const to = new Date(`${addDays(next, 1)}T00:00:00`).toISOString()
    const found = await call(`${base}/${id}/instances?showDeleted=true&timeMin=${encodeURIComponent(from)}&timeMax=${encodeURIComponent(to)}`)
    for (const i of (found.items ?? []) as GEvent[])
      if ((i.status === 'cancelled') !== paid) await call(`${base}/${i.id}`, 'PATCH', { status: paid ? 'cancelled' : 'confirmed' })
    await call(`${base}/${id}`, 'PATCH', { extendedProperties: { private: { cleared: paid ? next : '' } } })
  }

  // Bills that no longer have a due day.
  for (const id of ours.keys())
    try {
      await call(`${base}/${id}`, 'DELETE')
    } catch (e) {
      if (!gone(e)) throw e
    }
}
