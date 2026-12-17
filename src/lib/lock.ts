import { useSyncExternalStore } from 'react'

/**
 * A PIN that hides the app from other people using the phone.
 * Only a salted PBKDF2 hash is stored. This is a privacy screen: the data itself is not encrypted.
 */
export interface LockConfig {
  salt: string
  hash: string
  length: number
  /** Seconds in the background before the app locks again (0 = immediately). */
  after: number
}

const KEY = 'tbg.lock'
const FAILS_KEY = 'tbg.lock.fails'
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function getLock(): LockConfig | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {
    return null
  }
}

/** Returns the raw stored string so React gets a stable snapshot; parse it with getLock(). */
export const useLockSetting = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => {
        listeners.delete(cb)
      }
    },
    () => localStorage.getItem(KEY),
  )

async function hashPin(pin: string, salt: string) {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 210_000, hash: 'SHA-256' }, key, 256)
  return btoa(String.fromCharCode(...new Uint8Array(bits)))
}

export async function setPin(pin: string) {
  const salt = crypto.randomUUID()
  const config: LockConfig = { salt, hash: await hashPin(pin, salt), length: pin.length, after: getLock()?.after ?? 60 }
  localStorage.setItem(KEY, JSON.stringify(config))
  localStorage.removeItem(FAILS_KEY)
  emit()
}

export function setLockAfter(seconds: number) {
  const l = getLock()
  if (!l) return
  localStorage.setItem(KEY, JSON.stringify({ ...l, after: seconds }))
  emit()
}

export function removePin() {
  localStorage.removeItem(KEY)
  localStorage.removeItem(FAILS_KEY)
  emit()
}

interface Fails {
  count: number
  until: number
}
const getFails = (): Fails => {
  try {
    return JSON.parse(localStorage.getItem(FAILS_KEY) ?? '') as Fails
  } catch {
    return { count: 0, until: 0 }
  }
}

/** Milliseconds until another attempt is allowed (after 5 wrong tries, 30s, doubling each time). */
export const lockoutRemaining = () => Math.max(0, getFails().until - Date.now())

export async function verifyPin(pin: string) {
  const l = getLock()
  if (!l || lockoutRemaining() > 0) return false
  const ok = (await hashPin(pin, l.salt)) === l.hash
  if (ok) localStorage.removeItem(FAILS_KEY)
  else {
    const f = getFails()
    const count = f.count + 1
    const until = count >= 5 && count % 5 === 0 ? Date.now() + 30_000 * 2 ** (count / 5 - 1) : f.until
    localStorage.setItem(FAILS_KEY, JSON.stringify({ count, until }))
  }
  return ok
}
