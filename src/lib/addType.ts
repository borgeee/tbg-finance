import { useSyncExternalStore } from 'react'

let open = false
const listeners = new Set<() => void>()
const set = (next: boolean) => {
  open = next
  listeners.forEach((l) => l())
}

/** Opens the popup that asks what to add: an expense, a transfer or income. */
export const chooseType = () => set(true)
export const closeChooser = () => set(false)

export const useChoosingType = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => open)
