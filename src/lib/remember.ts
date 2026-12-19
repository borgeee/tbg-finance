import { useCallback, useEffect, useState } from 'react'

const keyOf = (key: string) => `tbg.ui.${key}`

const PRESET = 'tbg.preset'

/** Changes a remembered value from outside the screen that uses it, whether or not that screen is open. */
export function presetRemembered<T>(key: string, initial: T, update: (prev: T) => T) {
  localStorage.setItem(keyOf(key), JSON.stringify(update(read(keyOf(key), initial))))
  window.dispatchEvent(new CustomEvent(PRESET, { detail: keyOf(key) }))
}

function read<T>(storageKey: string, initial: T): T {
  try {
    const saved = localStorage.getItem(storageKey)
    return saved === null ? initial : (JSON.parse(saved) as T)
  } catch {
    return initial
  }
}

/**
 * Like useState, but the value is saved on this device, so tabs, filters and opened sections
 * stay as you left them after leaving a screen, refreshing or reopening the app.
 */
export function useRemembered<T>(key: string, initial: T): [T, (next: T | ((prev: T) => T)) => void] {
  const storageKey = keyOf(key)
  const [value, setValue] = useState<T>(() => read(storageKey, initial))
  useEffect(() => {
    const onPreset = (e: Event) => {
      if ((e as CustomEvent<string>).detail === storageKey) setValue((prev) => read(storageKey, prev))
    }
    window.addEventListener(PRESET, onPreset)
    return () => window.removeEventListener(PRESET, onPreset)
  }, [storageKey])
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
