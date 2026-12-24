import { useSyncExternalStore } from 'react'

export interface Question {
  title: string
  text?: string
  /** The button that goes ahead, e.g. "Delete". */
  yes: string
}

export interface Popup {
  title: string
  text?: string
  /** Without it, it's a message: just OK. */
  yes?: string
  answer: (yes: boolean) => void
}

let question: Popup | null = null
/** Messages wait their turn, so none is missed. */
let messages: Popup[] = []
/** Messages can show amounts, so they wait until the app says it's unlocked. */
let held = true
let current: Popup | null = null
const listeners = new Set<() => void>()
const update = () => {
  current = question ?? (held ? null : (messages[0] ?? null))
  listeners.forEach((l) => l())
}

/** Asks in the app's own popup before something that can't be undone. True when they go ahead. */
export function ask(q: Question): Promise<boolean> {
  question?.answer(false)
  return new Promise((resolve) => {
    question = {
      ...q,
      answer: (yes) => {
        question = null
        update()
        resolve(yes)
      },
    }
    update()
  })
}

/** Says something in the same popup, with only OK. It stays until it's closed. */
export function tell(title: string, text?: string) {
  const message: Popup = {
    title,
    text,
    answer: () => {
      messages = messages.filter((m) => m !== message)
      update()
    },
  }
  messages = [...messages, message]
  update()
}

/** Keeps messages back while the PIN screen is showing. */
export function holdMessages(on: boolean) {
  held = on
  update()
}

export const usePopup = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => current)
