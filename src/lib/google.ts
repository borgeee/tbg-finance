/**
 * Google sign-in (OAuth 2.0 for client-side apps, redirect flow) and the Drive calls sync needs.
 *
 * Redirect rather than a popup: popups are unreliable in an installed Android app. The app only asks for
 * `drive.appdata`, a private folder in the user's Drive that only this app can see. Access tokens last
 * about an hour; Google has no way to refresh them without a server, so signing in again is a quick
 * redirect (usually no password) when the token has expired.
 */

export const CLIENT_ID = '822444809296-mob1h4keqk1iv046i23al22j07jpsapu.apps.googleusercontent.com'
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
/** Only a calendar this app creates itself: it can't see any other calendar. Asked for when reminders are turned on. */
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created'
const FILE_NAME = 'tbg-finance-sync.json'

const TOKEN_KEY = 'tbg.sync.token'
const STATE_KEY = 'tbg.sync.oauth'
const EMAIL_KEY = 'tbg.sync.email'
/** Set when calendar permission was refused on this device, so signing in doesn't keep asking for it. */
const CALENDAR_DECLINED = 'tbg.cal.declined'

const calendarWanted = () => {
  try {
    return !!JSON.parse(localStorage.getItem('tbg.cal.state') ?? 'null')?.on && !localStorage.getItem(CALENDAR_DECLINED)
  } catch {
    return false
  }
}

export class SignInNeeded extends Error {
  constructor() {
    super('Sign in to Google again to sync.')
  }
}

const redirectUri = () => location.origin + import.meta.env.BASE_URL

// ---------- token ----------

export function getToken(): string | null {
  try {
    const t = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null') as { token: string; expires: number } | null
    return t && t.expires > Date.now() ? t.token : null
  } catch {
    return null
  }
}

/** Whether the current sign-in includes permission for the app's own calendar. */
export function hasCalendarAccess() {
  if (!getToken()) return false
  return ((JSON.parse(localStorage.getItem(TOKEN_KEY)!).scope as string | undefined) ?? '').split(' ').includes(CALENDAR_SCOPE)
}
export const askForCalendarAgain = () => localStorage.removeItem(CALENDAR_DECLINED)

export const clearToken = () => localStorage.removeItem(TOKEN_KEY)
export const accountEmail = () => localStorage.getItem(EMAIL_KEY) ?? ''

// ---------- sign-in redirect ----------

/**
 * Leaves the app for Google's sign-in page; Google sends the user back to the app afterwards.
 * `replace` leaves nothing to go back to, for when the user is closing the app.
 * `silent` tries without any Google screen (works when already signed in and permission was given).
 */
export function startSignIn({ silent = false, returnTo = '/settings/sync', replace = false } = {}) {
  const state = crypto.randomUUID()
  // localStorage, not sessionStorage: on Android the return trip may land in a different browser tab.
  localStorage.setItem(STATE_KEY, JSON.stringify({ state, returnTo, silent, at: Date.now() }))
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'token',
    scope: calendarWanted() ? `${SCOPE} ${CALENDAR_SCOPE}` : SCOPE,
    state,
    include_granted_scopes: 'true',
  })
  if (silent) params.set('prompt', 'none')
  const hint = accountEmail()
  if (hint) params.set('login_hint', hint)
  location[replace ? 'replace' : 'assign'](`https://accounts.google.com/o/oauth2/v2/auth?${params}`)
}

/** True when this page load is the return trip from a sign-in the user started moments ago. */
export let justSignedIn = false

export interface SignInResult {
  ok: boolean
  /** Google's error code, or 'state' / 'scope' for our own checks. */
  error?: string
  silent?: boolean
  /** The user tapped sync moments ago in this app (used to skip the PIN after the round trip). */
  fresh: boolean
}

/**
 * Call once at startup, before the app reads the URL: if Google just sent the user back, store the
 * token, put the app's own route back in the address bar, and report what happened.
 */
export function handleSignInReturn(): SignInResult | null {
  const hash = location.hash.slice(1)
  if (!/(^|&)(access_token|error)=/.test(hash)) return null
  const p = new URLSearchParams(hash)
  let saved: { state: string; returnTo: string; silent: boolean; at: number } | null = null
  try {
    saved = JSON.parse(localStorage.getItem(STATE_KEY) ?? 'null')
  } catch {
    /* ignore */
  }
  localStorage.removeItem(STATE_KEY)
  history.replaceState(null, '', `${location.pathname}${location.search}#${saved?.returnTo ?? '/settings/sync'}`)

  if (!saved || p.get('state') !== saved.state) return { ok: false, error: 'state', fresh: false }
  const fresh = Date.now() - saved.at < 5 * 60_000
  justSignedIn = fresh
  const noCalendar = calendarWanted() && !(p.get('scope') ?? '').split(' ').includes(CALENDAR_SCOPE)
  if (noCalendar && (!p.get('error') || p.get('error') === 'access_denied')) localStorage.setItem(CALENDAR_DECLINED, '1')
  if (p.get('error')) return { ok: false, error: p.get('error')!, silent: saved.silent, fresh }
  const token = p.get('access_token')
  if (!token) return { ok: false, error: 'no_token', fresh }
  if (!(p.get('scope') ?? '').split(' ').includes(SCOPE)) return { ok: false, error: 'scope', fresh }
  const seconds = Number(p.get('expires_in')) || 3600
  localStorage.setItem(TOKEN_KEY, JSON.stringify({ token, scope: p.get('scope'), expires: Date.now() + (seconds - 120) * 1000 }))
  return { ok: true, fresh }
}

/** Best effort: tells Google to forget this app's access. */
export async function revokeAccess() {
  const token = getToken()
  clearToken()
  localStorage.removeItem(EMAIL_KEY)
  if (token)
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: 'POST' }).catch(() => undefined)
}

// ---------- Drive ----------

export class GoogleError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function googleApi(url: string, init: RequestInit = {}, service = 'Google Drive') {
  const token = getToken()
  if (!token) throw new SignInNeeded()
  let res: Response
  try {
    res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } })
  } catch {
    throw new Error(`Couldn't reach ${service}. Check your internet connection.`)
  }
  if (res.status === 401) {
    clearToken()
    throw new SignInNeeded()
  }
  if (!res.ok) {
    let detail = ''
    try {
      detail = (await res.json())?.error?.message ?? ''
    } catch {
      /* ignore */
    }
    throw new GoogleError(res.status, `${service} error ${res.status}${detail ? `: ${detail}` : ''}`)
  }
  return res
}

const api = googleApi
const DRIVE = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'

/** Remembers which Google account is connected (for display and to skip the account picker). */
export async function loadAccountEmail() {
  try {
    const res = await api(`${DRIVE}/about?fields=user(emailAddress)`)
    const email = (await res.json())?.user?.emailAddress
    if (email) localStorage.setItem(EMAIL_KEY, email)
  } catch (e) {
    if (e instanceof SignInNeeded) throw e
  }
}

export async function findSyncFile(): Promise<{ id: string } | null> {
  const q = encodeURIComponent(`name = '${FILE_NAME}' and trashed = false`)
  const res = await api(`${DRIVE}/files?spaces=appDataFolder&q=${q}&orderBy=createdTime&fields=files(id)&pageSize=10`)
  const files = ((await res.json())?.files ?? []) as { id: string }[]
  return files[0] ?? null
}

export async function downloadSyncFile(id: string) {
  return (await api(`${DRIVE}/files/${id}?alt=media`)).text()
}

/** Creates the sync file (id null) or replaces its contents. Returns the file id. */
export async function uploadSyncFile(id: string | null, content: string): Promise<string> {
  const boundary = `tbg${crypto.randomUUID()}`
  const meta = id ? {} : { name: FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' }
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--`
  const res = await api(`${UPLOAD}/files${id ? `/${id}` : ''}?uploadType=multipart&fields=id`, {
    method: id ? 'PATCH' : 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  })
  return (await res.json()).id
}

export async function deleteSyncFile(id: string) {
  await api(`${DRIVE}/files/${id}`, { method: 'DELETE' })
}
