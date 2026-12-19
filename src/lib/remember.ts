import { useCallback, useState } from 'react'

const keyOf = (key: string) => `tbg.ui.${key}`

/** Sets a remembered value from another screen, before opening the screen that uses it. */
export const presetRemembered = (key: string, value: unknown) => localStorage.setItem(keyOf(key), JSON.stringify(value))

/**
 * Like useState, but the value is saved on this device, so tabs, filters and opened sections
 * stay as you left them after leaving a screen, refreshing or reopening the app.
 */
export function useRemembered<T>(key: string, initial: T): [T, (next: T | ((prev: T) => T)) => void] {
  const storageKey = keyOf(key)
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      return saved === null ? initial : (JSON.parse(saved) as T)
    } catch {
      return initial
    }
  })
  const set = useCallback(
    (next: T | ((prev: T) => T)) =>
      setValue((prev) => {
        const v = typeof next === 'function' ? (next as (p: T) => T)(prev) : next
        localStorage.setItem(storageKey, JSON.stringify(v))
        return v
      }),
    [storageKey],
  )
  return [value, set]
}

/** A remembered set of ids, e.g. which sections are expanded. */
export function useRememberedSet(key: string): [Set<number>, (update: (prev: Set<number>) => Set<number>) => void] {
  const [ids, setIds] = useRemembered<number[]>(key, [])
  const set = useCallback((update: (prev: Set<number>) => Set<number>) => setIds((prev) => [...update(new Set(prev))]), [setIds])
  return [new Set(ids), set]
}
