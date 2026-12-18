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
  history.replaceState(null, '', `#${path}`)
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

const ROUTE_KEY = 'tbg.route'

/** Remember the screen you're on, so reopening or refreshing the app comes back to it. */
export const rememberRoute = (route: string) => localStorage.setItem(ROUTE_KEY, route)

/** At startup, if the app was opened without a screen in the address, go back to the last one. */
export function restoreRoute() {
  const saved = localStorage.getItem(ROUTE_KEY)
  if (!location.hash.replace(/^#/, '') && saved && saved !== '/') history.replaceState(null, '', `${location.pathname}${location.search}#${saved}`)
}
