import { useSyncExternalStore } from 'react'

export interface Toast {
  id: number
  message: string
  tone: 'info' | 'success' | 'warning' | 'error'
}

let toasts: Toast[] = []
let nextId = 1
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id)
  emit()
}

export function showToast(message: string, tone: Toast['tone'] = 'info', ms = 5000) {
  const id = nextId++
  toasts = [...toasts, { id, message, tone }].slice(-3)
  emit()
  setTimeout(() => dismissToast(id), ms)
}

export const useToasts = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => {
        listeners.delete(cb)
      }
    },
    () => toasts,
  )
