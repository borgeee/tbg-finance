import { useSyncExternalStore } from 'react'

export interface Question {
  title: string
  text?: string
  /** The button that goes ahead, e.g. "Delete". */
  yes: string
}

let current: (Question & { answer: (yes: boolean) => void }) | null = null
const listeners = new Set<() => void>()
const set = (next: typeof current) => {
  current = next
  listeners.forEach((l) => l())
}

/** Asks in the app's own popup before something that can't be undone. True when they go ahead. */
export function ask(question: Question): Promise<boolean> {
  current?.answer(false)
  return new Promise((resolve) =>
    set({
      ...question,
      answer: (yes) => {
        set(null)
        resolve(yes)
      },
    }),
  )
}

export const useQuestion = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => current)
