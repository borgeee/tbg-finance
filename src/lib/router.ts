import { useSyncExternalStore } from 'react'

const getRoute = () => location.hash.replace(/^#/, '') || '/'

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

export const useRoute = () => useSyncExternalStore(subscribe, getRoute)

let pushedInApp = 0

/** Push a new screen (back button returns here). */
export function navigate(path: string) {
  pushedInApp++
  location.hash = path
}

/** Switch tabs without growing history, so Android's back button leaves the app from a tab. */
export function switchTab(path: string) {
  // Keeps the entry's mark (see exitGuard).
  history.replaceState(history.state, '', `#${path}`)
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}

export function goBack(fallback = '/') {
  if (pushedInApp > 0) {
    pushedInApp--
    history.back()
  } else {
    switchTab(fallback)
  }
}
