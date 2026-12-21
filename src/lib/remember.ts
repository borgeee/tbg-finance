import { useCallback, useEffect, useRef, useState } from 'react'

const keyOf = (key: string) => `tbg.ui.${key}`

const PRESET = 'tbg.preset'

/** Changes a remembered value from outside the screen that uses it, whether or not that screen is open. */
export function presetRemembered<T>(key: string, initial: T, update: (prev: T) => T) {
  sessionStorage.setItem(keyOf(key), JSON.stringify(update(read(keyOf(key), initial))))
  window.dispatchEvent(new CustomEvent(PRESET, { detail: keyOf(key) }))
}

/** Closes every dropdown and puts Home back on its first tab, for when you switch menus. */
export function startFresh() {
  for (const k of Object.keys(sessionStorage)) {
    if (!k.startsWith(keyOf('open.')) && k !== keyOf('home.view')) continue
    sessionStorage.removeItem(k)
    window.dispatchEvent(new CustomEvent(PRESET, { detail: k }))
  }
}

function read<T>(storageKey: string, initial: T): T {
  try {
    const saved = sessionStorage.getItem(storageKey)
    return saved === null ? initial : (JSON.parse(saved) as T)
  } catch {
    return initial
  }
}

/**
 * Like useState, but tabs, filters and opened sections stay as you left them after leaving a
 * screen or refreshing. Closing the app forgets them, and switching menus closes what's open.
 */
export function useRemembered<T>(key: string, initial: T): [T, (next: T | ((prev: T) => T)) => void] {
  const storageKey = keyOf(key)
  const [value, setValue] = useState<T>(() => read(storageKey, initial))
  const start = useRef(initial)
  useEffect(() => {
    const onPreset = (e: Event) => {
      if ((e as CustomEvent<string>).detail === storageKey) setValue(read(storageKey, start.current))
    }
    window.addEventListener(PRESET, onPreset)
    return () => window.removeEventListener(PRESET, onPreset)
  }, [storageKey])
  const set = useCallback(
    (next: T | ((prev: T) => T)) =>
      setValue((prev) => {
        const v = typeof next === 'function' ? (next as (p: T) => T)(prev) : next
        sessionStorage.setItem(storageKey, JSON.stringify(v))
        return v
      }),
    [storageKey],
  )
  return [value, set]
}

/** Removes what older versions kept after the app was closed. */
export function forgetOldState() {
  for (const k of Object.keys(localStorage)) if (k.startsWith('tbg.ui.') || k === 'tbg.homeView' || k === 'tbg.route') localStorage.removeItem(k)
}

/** A remembered set of ids, e.g. which sections are expanded. */
export function useRememberedSet(key: string): [Set<number>, (update: (prev: Set<number>) => Set<number>) => void] {
  const [ids, setIds] = useRemembered<number[]>(key, [])
  const set = useCallback((update: (prev: Set<number>) => Set<number>) => setIds((prev) => [...update(new Set(prev))]), [setIds])
  return [new Set(ids), set]
}
