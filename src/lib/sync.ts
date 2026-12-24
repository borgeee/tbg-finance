/**
 * Google Drive sync.
 *
 * One JSON file in the user's private Drive app folder holds every record from every device, keyed by
 * `uid` (local numeric ids differ per device, so references between records travel as uids too).
 * A sync downloads the file, merges it with this device (the newest `updatedAt` wins per record;
 * a remembered deletion wins over anything older than it), saves the result locally, and uploads it
 * if anything changed. Running the same merge on every device makes them converge.
 */
import { useSyncExternalStore } from 'react'
import { changeEvents, db, type Account, type Category, type Deletion, type Recurring, type SyncTable, type Transaction, type Trip } from './db'
import * as google from './google'
import { calendarState, deleteCalendar, ensureCalendar, resetCalendar, setCalendarError, setCalendarState, syncCalendar, type CalendarState } from './calendar'
import { getCurrency, setCurrency } from './settings'
import { tell } from './ask'

type Meta = { uid: string; updatedAt: number }
type SCategory = Omit<Category, 'id' | 'parentId'> & Meta & { parentUid?: string }
type SAccount = Omit<Account, 'id' | 'parentId' | 'categoryId' | 'holdsFor'> & Meta & { parentUid?: string; categoryUid?: string; holdsForUid?: string }
type SAside = { asideFromUid?: string; asideToUid?: string }
type SRecurring = Omit<Recurring, 'id' | 'categoryId' | 'accountId' | 'toAccountId' | 'asideFrom' | 'asideTo'> & Meta & SAside & { categoryUid: string; accountUid: string; toAccountUid?: string }
type STransaction = Omit<Transaction, 'id' | 'categoryId' | 'accountId' | 'toAccountId' | 'recurringId' | 'asideFrom' | 'asideTo' | 'owedBy' | 'paybackFor' | 'tripId'> &
  Meta & SAside & { tripUid?: string; owedByUid?: string; paybackForUid?: string; categoryUid: string; accountUid: string; toAccountUid?: string; recurringUid?: string }
type STrip = Omit<Trip, 'id' | 'fundId'> & Meta & { fundUid?: string }

export interface SyncData {
  categories: SCategory[]
  accounts: SAccount[]
  recurring: SRecurring[]
  trips: STrip[]
  transactions: STransaction[]
  deletions: Deletion[]
}

interface SyncFile extends SyncData {
  app: 'tbg-finance-sync'
  version: 1
  savedAt: number
  currency: string
  calendar?: CalendarState
}

const EMPTY: SyncData = { categories: [], accounts: [], recurring: [], trips: [], transactions: [], deletions: [] }
const LISTS = ['categories', 'accounts', 'recurring', 'trips', 'transactions'] as const

// ---------- persisted state ----------

const KEYS = {
  connected: 'tbg.sync.connected',
  last: 'tbg.sync.last',
  dirty: 'tbg.sync.dirty',
  force: 'tbg.sync.forcePush',
}

export const isConnected = () => localStorage.getItem(KEYS.connected) === '1'
export const lastSyncAt = () => Number(localStorage.getItem(KEYS.last)) || 0
export const hasUnsyncedChanges = () => localStorage.getItem(KEYS.dirty) === '1'

// ---------- status (for the UI) ----------

export type SyncPhase = 'off' | 'idle' | 'syncing' | 'signin' | 'choose' | 'error'
export interface SyncStatus {
  phase: SyncPhase
  error?: string
}

let status: SyncStatus = { phase: isConnected() ? (google.getToken() ? 'idle' : 'signin') : 'off' }
const listeners = new Set<() => void>()
function setStatus(s: SyncStatus) {
  status = s
  listeners.forEach((l) => l())
}
const touch = () => setStatus({ ...status })

/** Whether the last sync finished without trouble. */
export const syncWorked = () => status.phase === 'idle'

export const useSyncStatus = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => {
        listeners.delete(cb)
      }
    },
    () => status,
  )

// ---------- local <-> sync format ----------

/** Reads this device's data in sync format. Call inside a Dexie transaction. */
async function readLocal(): Promise<SyncData> {
  const [cats, accs, recs, trips, txs, deletions] = await Promise.all([
    db.categories.toArray(),
    db.accounts.toArray(),
    db.recurring.toArray(),
    db.trips.toArray(),
    db.transactions.toArray(),
    db.deletions.toArray(),
  ])
  const catUid = new Map(cats.map((c) => [c.id, c.uid!]))
  const accUid = new Map(accs.map((a) => [a.id, a.uid!]))
  const recUid = new Map(recs.map((r) => [r.id, r.uid!]))
  const tripUids = new Map(trips.map((t) => [t.id, t.uid!]))
  const meta = (r: { uid?: string; updatedAt?: number }) => ({ uid: r.uid!, updatedAt: r.updatedAt ?? 0 })
  const toUid = (id?: number) => (id !== undefined && accUid.has(id) ? { toAccountUid: accUid.get(id)! } : {})
  const toAside = (from?: number, to?: number) =>
    from !== undefined && to !== undefined && accUid.has(from) && accUid.has(to) ? { asideFromUid: accUid.get(from)!, asideToUid: accUid.get(to)! } : {}
  return {
    categories: cats.map(({ id, parentId, ...c }) => ({
      ...c,
      ...meta(c),
      ...(parentId !== undefined && catUid.has(parentId) ? { parentUid: catUid.get(parentId)! } : {}),
    })),
    accounts: accs.map(({ id, parentId, categoryId, holdsFor, ...a }) => ({
      ...a,
      ...meta(a),
      ...(parentId !== undefined && accUid.has(parentId) ? { parentUid: accUid.get(parentId)! } : {}),
      ...(categoryId !== undefined && catUid.has(categoryId) ? { categoryUid: catUid.get(categoryId)! } : {}),
      ...(holdsFor !== undefined && accUid.has(holdsFor) ? { holdsForUid: accUid.get(holdsFor)! } : {}),
    })),
    recurring: recs.map(({ id, categoryId, accountId, toAccountId, asideFrom, asideTo, ...r }) => ({
      ...r,
      ...meta(r),
      categoryUid: catUid.get(categoryId) ?? '',
      accountUid: accUid.get(accountId) ?? '',
      ...toUid(toAccountId),
      ...toAside(asideFrom, asideTo),
    })),
    trips: trips.map(({ id, fundId, ...t }) => ({
      ...t,
      ...meta(t),
      ...(fundId !== undefined && accUid.has(fundId) ? { fundUid: accUid.get(fundId)! } : {}),
    })),
    transactions: txs.map(({ id, categoryId, accountId, toAccountId, recurringId, asideFrom, asideTo, owedBy, paybackFor, tripId, ...t }) => {
      const recurringUid = recurringId !== undefined ? recUid.get(recurringId) : undefined
      return {
        ...t,
        ...meta(t),
        categoryUid: catUid.get(categoryId) ?? '',
        accountUid: accUid.get(accountId) ?? '',
        ...toUid(toAccountId),
        ...toAside(asideFrom, asideTo),
        ...(owedBy !== undefined && accUid.has(owedBy) ? { owedByUid: accUid.get(owedBy)! } : {}),
        ...(paybackFor !== undefined && accUid.has(paybackFor) ? { paybackForUid: accUid.get(paybackFor)! } : {}),
        ...(recurringUid ? { recurringUid } : {}),
        ...(tripId !== undefined && tripUids.has(tripId) ? { tripUid: tripUids.get(tripId)! } : {}),
      }
    }),
    deletions,
  }
}

const byUid = (a: { uid: string }, b: { uid: string }) => (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0)

/** Combines two copies: newest version of each record wins; a deletion wins over older versions. */
export function merge(a: SyncData, b: SyncData): SyncData {
  const dead = new Map<string, Deletion>()
  for (const d of [...a.deletions, ...b.deletions]) {
    const cur = dead.get(d.uid)
    if (!cur || d.at > cur.at) dead.set(d.uid, d)
  }
  const pick = <T extends Meta>(x: T[], y: T[]) => {
    const m = new Map<string, T>()
    for (const r of [...x, ...y]) {
      const cur = m.get(r.uid)
      if (!cur || r.updatedAt > cur.updatedAt) m.set(r.uid, r)
    }
    return [...m.values()].filter((r) => !((dead.get(r.uid)?.at ?? -1) >= r.updatedAt)).sort(byUid)
  }
  return {
    categories: pick(a.categories, b.categories),
    accounts: pick(a.accounts, b.accounts),
    recurring: pick(a.recurring, b.recurring),
    trips: pick(a.trips, b.trips),
    transactions: pick(a.transactions, b.transactions),
    deletions: [...dead.values()].sort(byUid),
  }
}

/** Writes `data` into this device's database, adding, updating and deleting only what differs. */
async function applyToLocal(data: SyncData, replace: boolean) {
  const ids = { categories: new Map<string, number>(), accounts: new Map<string, number>(), recurring: new Map<string, number>(), trips: new Map<string, number>() }

  const categoryFor = (uid: string, kind: string) => {
    if (kind === 'transfer') return 0 // transfers have no category
    const id = ids.categories.get(uid)
    if (id !== undefined) return id
    // The category is gone (deleted on another device): fall back to "Other" of the same kind.
    const fallback =
      data.categories.find((c) => c.kind === kind && /^other/i.test(c.name)) ?? data.categories.find((c) => c.kind === kind)
    return (fallback && ids.categories.get(fallback.uid)) ?? 0
  }
  const accountFor = (uid: string) => ids.accounts.get(uid) ?? ids.accounts.get(data.accounts[0]?.uid ?? '') ?? 0

  const asideFor = ({ asideFromUid, asideToUid }: SAside) => {
    const asideFrom = ids.accounts.get(asideFromUid ?? '')
    const asideTo = ids.accounts.get(asideToUid ?? '')
    return asideFrom !== undefined && asideTo !== undefined ? { asideFrom, asideTo } : {}
  }

  const toRow = (table: (typeof LISTS)[number], rec: SyncData[(typeof LISTS)[number]][number]) => {
    if (table === 'recurring') {
      const { categoryUid, accountUid, toAccountUid, asideFromUid, asideToUid, ...r } = rec as SRecurring
      return { ...r, categoryId: categoryFor(categoryUid, r.type), accountId: accountFor(accountUid), ...(toAccountUid ? { toAccountId: accountFor(toAccountUid) } : {}), ...asideFor({ asideFromUid, asideToUid }) }
    }
    if (table === 'transactions') {
      const { categoryUid, accountUid, toAccountUid, recurringUid, asideFromUid, asideToUid, owedByUid, paybackForUid, tripUid, ...t } = rec as STransaction
      const tripId = ids.trips.get(tripUid ?? '')
      const owedBy = ids.accounts.get(owedByUid ?? '')
      const paybackFor = ids.accounts.get(paybackForUid ?? '')
      const recurringId = recurringUid ? ids.recurring.get(recurringUid) : undefined
      return {
        ...t,
        categoryId: categoryFor(categoryUid, t.type),
        accountId: accountFor(accountUid),
        ...(toAccountUid ? { toAccountId: accountFor(toAccountUid) } : {}),
        ...asideFor({ asideFromUid, asideToUid }),
        ...(owedBy !== undefined ? { owedBy } : {}),
        ...(paybackFor !== undefined ? { paybackFor } : {}),
        ...(recurringId !== undefined ? { recurringId } : {}),
        // A trip this device hasn't got yet (an older version of the app leaves trips out of the file) is linked once it arrives.
        ...(tripId !== undefined ? { tripId } : tripUid ? { tripUid } : {}),
      }
    }
    if (table === 'trips') {
      const { fundUid, ...t } = rec as STrip
      const fundId = ids.accounts.get(fundUid ?? '')
      return { ...t, ...(fundId !== undefined ? { fundId } : {}) }
    }
    if (table === 'categories') {
      const { parentUid, ...c } = rec as SCategory
      const parentId = parentUid ? ids.categories.get(parentUid) : undefined
      return { ...c, ...(parentId !== undefined ? { parentId } : {}) }
    }
    if (table === 'accounts') {
      const { parentUid, categoryUid, holdsForUid, ...a } = rec as SAccount
      const holdsFor = holdsForUid ? ids.accounts.get(holdsForUid) : undefined
      const parentId = parentUid ? ids.accounts.get(parentUid) : undefined
      const categoryId = categoryUid ? ids.categories.get(categoryUid) : undefined
      return { ...a, ...(parentId !== undefined ? { parentId } : {}), ...(categoryId !== undefined ? { categoryId } : {}), ...(holdsFor !== undefined ? { holdsFor } : {}) }
    }
    return { ...rec }
  }

  for (const table of LISTS) {
    const t = db.table(table)
    if (replace) await t.clear()
    const local = replace ? [] : ((await t.toArray()) as { id: number; uid: string; updatedAt?: number }[])
    const localByUid = new Map(local.map((r) => [r.uid, r]))
    const keep = new Set(data[table].map((r) => r.uid))
    const gone = local.filter((r) => !keep.has(r.uid)).map((r) => r.id)
    if (gone.length) await t.bulkDelete(gone)
    // Expenses on a deleted trip count in the monthly budgets again.
    if (gone.length && table === 'trips') await db.transactions.filter((x) => x.tripId !== undefined && gone.includes(x.tripId)).modify({ tripId: undefined, tripPart: undefined })

    const idMap = table === 'transactions' ? null : ids[table]
    // Banks before their funds and categories before their subcategories, so children can find their parent's local id.
    const recs =
      table === 'accounts'
        ? [...data.accounts].sort((a, b) => Number(!!a.parentUid) - Number(!!b.parentUid))
        : table === 'categories'
          ? [...data.categories].sort((a, b) => Number(!!a.parentUid) - Number(!!b.parentUid))
          : data[table]
    for (const rec of recs) {
      const cur = localByUid.get(rec.uid)
      const row = toRow(table, rec)
      if (!cur) {
        const id = (await t.add(row)) as number
        idMap?.set(rec.uid, id)
      } else {
        idMap?.set(rec.uid, cur.id)
        // An older version of the app saves links it doesn't know as they came; those are read again here.
        const unread = 'asideFromUid' in cur || 'holdsForUid' in cur || 'owedByUid' in cur || 'paybackForUid' in cur || 'tripUid' in cur
        if (unread || rec.updatedAt > (cur.updatedAt ?? 0)) await t.put({ ...row, id: cur.id })
      }
    }
  }

  if (replace) await db.deletions.clear()
  await db.deletions.bulkPut(data.deletions)
}

/** Deterministic JSON (sorted keys), to tell whether anything actually changed. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
      .join(',')}}`
  }
  return JSON.stringify(v)
}
const contentKey = (d: SyncData, currency: string) =>
  stable({ currency, ...Object.fromEntries([...LISTS, 'deletions'].map((k) => [k, [...d[k as keyof SyncData]].sort(byUid)])) })

function parseSyncFile(text: string): SyncFile {
  let f: SyncFile
  try {
    f = JSON.parse(text)
  } catch {
    throw new Error('The sync file in Google Drive is damaged.')
  }
  if (f?.app !== 'tbg-finance-sync') throw new Error('The sync file in Google Drive is not from TBG Finance.')
  if (f.version !== 1) throw new Error('Your other device has a newer version of TBG Finance. Update this app and sync again.')
  const ok = (r: { uid?: unknown }) => typeof r?.uid === 'string'
  for (const k of [...LISTS, 'deletions'] as const) f[k] = (Array.isArray(f[k]) ? f[k] : []).filter(ok) as never
  for (const k of LISTS) for (const r of f[k]) r.updatedAt = Number(r.updatedAt) || 0
  return f
}

// ---------- the sync itself ----------

let running: Promise<void> | null = null
let changeSeq = 0

/** Resolves once any sync in progress has finished. */
export const whenSynced = () => running ?? Promise.resolve()

export type SyncMode = 'useDrive' | 'useDevice'

/**
 * Syncs now. `useDrive` replaces this device's data with Drive's; `useDevice` replaces Drive's copy
 * with this device's (deleting on other devices whatever this device doesn't have).
 */
export function syncNow(mode?: SyncMode): Promise<void> {
  if (running) return running
  running = doSync(mode).finally(() => {
    running = null
  })
  return running
}

async function doSync(mode?: SyncMode) {
  if (!isConnected()) return
  if (!google.getToken()) return setStatus({ phase: 'signin' })
  setStatus({ phase: 'syncing' })
  const seqAtStart = changeSeq
  try {
    const file = await google.findSyncFile()
    const remote = file ? parseSyncFile(await google.downloadSyncFile(file.id)) : null

    if (!mode && localStorage.getItem(KEYS.force) === '1') mode = 'useDevice'
    if (!mode && remote && !lastSyncAt()) {
      // First sync on this device and Drive already has data: ask, unless there's nothing here to lose.
      const hasData = (await db.transactions.count()) + (await db.recurring.count()) > 0
      if (hasData) return setStatus({ phase: 'choose' })
      mode = 'useDrive'
    }

    let merged: SyncData
    changeEvents.applyingSync = true
    try {
      merged = await db.transaction('rw', [db.categories, db.accounts, db.recurring, db.trips, db.transactions, db.deletions], async () => {
        if (mode === 'useDrive' && remote) {
          await applyToLocal(remote, true)
          return remote
        }
        const local = await readLocal()
        if (mode === 'useDevice') {
          // Anything Drive has that this device doesn't is removed everywhere.
          const have = new Set([...LISTS.flatMap((k) => local[k].map((r) => r.uid)), ...local.deletions.map((d) => d.uid)])
          const now = Date.now()
          const extra: Deletion[] = []
          for (const k of LISTS) for (const r of remote?.[k] ?? []) if (!have.has(r.uid)) extra.push({ uid: r.uid, table: k as SyncTable, at: now })
          if (extra.length) await db.deletions.bulkPut(extra)
          return { ...local, deletions: [...local.deletions, ...extra].sort(byUid) }
        }
        const m = merge(local, remote ?? EMPTY)
        await applyToLocal(m, false)
        return m
      })
    } finally {
      changeEvents.applyingSync = false
    }

    if (mode === 'useDrive' && remote?.currency) setCurrency(remote.currency)
    const currency = getCurrency()
    if (remote?.calendar && remote.calendar.at > calendarState().at) setCalendarState(remote.calendar)
    // A calendar problem never stops the data from syncing; it's shown beside the reminders switch instead.
    let calendarProblem = ''
    const tryCalendar = (step: () => Promise<void>) =>
      step().catch((e) => {
        calendarProblem = (e as Error).message
      })
    await tryCalendar(ensureCalendar)
    const calendar = calendarState().at ? calendarState() : undefined
    if (!remote || stable(remote.calendar) !== stable(calendar) || contentKey(remote, remote.currency) !== contentKey(merged, currency)) {
      const out: SyncFile = { app: 'tbg-finance-sync', version: 1, savedAt: Date.now(), currency, ...(calendar ? { calendar } : {}), ...merged }
      await google.uploadSyncFile(file?.id ?? null, JSON.stringify(out))
    }

    if (!calendarProblem) await tryCalendar(syncCalendar)
    setCalendarError(calendarProblem)

    localStorage.setItem(KEYS.last, String(Date.now()))
    localStorage.removeItem(KEYS.force)
    if (changeSeq === seqAtStart) localStorage.removeItem(KEYS.dirty)
    else scheduleSync()
    setStatus({ phase: 'idle' })
  } catch (e) {
    if (e instanceof google.SignInNeeded) setStatus({ phase: 'signin' })
    else setStatus({ phase: 'error', error: (e as Error).message })
  }
}

// ---------- automatic syncing ----------

let timer: ReturnType<typeof setTimeout> | undefined
function scheduleSync(delay = 3000) {
  clearTimeout(timer)
  timer = setTimeout(() => {
    if (google.getToken()) syncNow()
    else if (isConnected()) setStatus({ phase: 'signin' })
  }, delay)
}

changeEvents.onLocalChange = () => {
  changeSeq++
  if (!isConnected()) return
  localStorage.setItem(KEYS.dirty, '1')
  queueMicrotask(touch)
  scheduleSync()
}

const SILENT_FAIL = ['interaction_required', 'login_required', 'consent_required', 'account_selection_required']

/** Call once at startup with the result of `handleSignInReturn()`. */
export function initSync(signIn: google.SignInResult | null) {
  if (signIn?.ok) {
    localStorage.setItem(KEYS.connected, '1')
    google.loadAccountEmail().catch(() => undefined)
    syncNow()
  } else if (signIn) {
    if (signIn.silent && signIn.error && SILENT_FAIL.includes(signIn.error)) {
      // Google needs the user to pick an account or confirm: show its page this time.
      return google.startSignIn({ returnTo: location.hash.slice(1) || '/' })
    }
    if (signIn.error === 'access_denied') tell('Google sign-in was cancelled')
    else if (signIn.error === 'scope')
      tell('Permission needed', 'TBG Finance needs permission to keep its own file in your Google Drive. Try again and leave that box ticked.')
    else tell("Google sign-in didn't finish", `Please try again. (${signIn.error})`)
    if (isConnected()) setStatus({ phase: 'signin' })
  } else if (isConnected() && google.getToken()) {
    syncNow()
  }

  document.addEventListener('visibilitychange', () => {
    if (!isConnected() || !google.getToken()) return
    if (document.visibilityState === 'visible' && Date.now() - lastSyncAt() > 30_000) syncNow()
    if (document.visibilityState === 'hidden' && hasUnsyncedChanges()) syncNow()
  })
  // Another tab (e.g. where Google's sign-in finished) may have stored a fresh token.
  window.addEventListener('storage', (e) => {
    if (e.key === 'tbg.sync.token' && google.getToken() && isConnected()) syncNow()
    else if (e.key?.startsWith('tbg.sync.')) touch()
  })
}

/** Starts the Google sign-in round trip. First connection shows Google's consent page. */
export function connect() {
  google.startSignIn({ returnTo: '/settings/sync' })
}

/** Signs in again (usually without any Google screen) and syncs when the app comes back. */
export function signInAgain(returnTo = location.hash.slice(1) || '/', replace = false) {
  google.startSignIn({ silent: true, returnTo, replace })
}

/** Turns Google Calendar reminders on, asking Google for permission first if this device doesn't have it. */
export async function connectCalendar() {
  if (!calendarState().on) setCalendarState({ on: true, at: Date.now() })
  google.askForCalendarAgain()
  if (!google.hasCalendarAccess()) return google.startSignIn({ returnTo: '/settings/sync' })
  touch()
  await whenSynced()
  await syncNow()
}

/** Turns them off and deletes the app's calendar. */
export async function disconnectCalendar() {
  await whenSynced()
  await deleteCalendar()
  setCalendarState({ on: false, at: Date.now() })
  setCalendarError('')
  touch()
  await syncNow()
}

export async function disconnect({ deleteDriveCopy = false } = {}) {
  if (deleteDriveCopy) {
    const file = await google.findSyncFile()
    if (file) await google.deleteSyncFile(file.id)
  }
  await google.revokeAccess()
  resetSync()
}

/** Forgets the connection on this device (used by Disconnect and by "erase everything"). */
export function resetSync() {
  resetCalendar()
  for (const k of Object.keys(localStorage)) if (k.startsWith('tbg.sync.')) localStorage.removeItem(k)
  setStatus({ phase: 'off' })
}

/** After restoring a backup, the next sync makes Drive (and so the other devices) match this device. */
export function markForcePush() {
  if (!isConnected()) return
  localStorage.setItem(KEYS.force, '1')
  localStorage.setItem(KEYS.dirty, '1')
  touch()
  scheduleSync(500)
}

export function syncAgeLabel(at = lastSyncAt()) {
  if (!at) return 'Not synced yet'
  const mins = Math.floor((Date.now() - at) / 60_000)
  if (mins < 1) return 'Synced just now'
  if (mins < 60) return `Synced ${mins} min ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `Synced ${hours} h ago`
  const days = Math.floor(hours / 24)
  return `Synced ${days === 1 ? 'yesterday' : `${days} days ago`}`
}
