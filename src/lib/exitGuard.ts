import { useEffect, useSyncExternalStore } from 'react'
import { useRoute } from './router'
import { hasUnsyncedChanges, isConnected, useSyncStatus } from './sync'

/**
 * Notices Android's Back button about to leave the app while there are changes that haven't synced.
 *
 * A page can't stop itself from closing, so an extra history entry is kept on top while there's something to
 * sync: Back removes that entry instead of leaving, and the app can ask first. Pressing Back again then leaves
 * as usual. Swiping the app away or pressing Home can't be noticed in time; no web app gets the chance.
 */
const TABS = ['/', '/transactions', '/insights', '/budgets', '/settings']
const isTab = (hash: string) => TABS.includes(hash.replace(/^#/, '') || '/')

const needsSync = () => isConnected() && hasUnsyncedChanges()
const mark = (): string | undefined => history.state?.tbg

let asking = false
/** Taking the extra entry away ourselves, now that there's nothing to ask about. */
let removing = false
/** The screen shown before the browser moved through its history. */
let here = location.hash
const listeners = new Set<() => void>()
function setAsking(on: boolean) {
  asking = on
  listeners.forEach((l) => l())
}

/** Adds the extra entry when there's something to sync, and removes it once there isn't. */
function update() {
  if (asking || removing || !isTab(location.hash)) return
  if (needsSync() && mark() !== 'app') {
    history.scrollRestoration = 'manual'
    if (mark() !== 'exit') history.replaceState({ tbg: 'exit' }, '')
    history.pushState({ tbg: 'app' }, '')
  } else if (!needsSync() && mark() === 'app') {
    removing = true
    history.back()
  }
}

window.addEventListener('popstate', (e) => {
  const from = here
  here = location.hash
  if (e.state?.tbg !== 'exit') return
  // Coming back from another screen, such as Add transaction: not leaving.
  if (!isTab(from)) return
  // The entry underneath may be from another tab of the app: stay on the one that was showing.
  history.replaceState({ tbg: 'exit' }, '', from || '#/')
  here = location.hash
  if (removing) removing = false
  else if (needsSync()) setAsking(true)
})
window.addEventListener('hashchange', () => (here = location.hash))

/** Whether to ask about syncing before leaving. Use once, in the part of the app that's always showing. */
export function useExitGuard() {
  const status = useSyncStatus()
  const route = useRoute()
  useEffect(update, [status, route])
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => {
        listeners.delete(cb)
      }
    },
    () => asking,
  )
}

/** Closes the question and carries on in the app. */
export function stay() {
  setAsking(false)
  update()
}

/** Closes the question and leaves. Chrome doesn't always let an app close itself; `onStillHere` runs if so. */
export function leave(onStillHere: () => void) {
  setAsking(false)
  window.close()
  setTimeout(onStillHere, 300)
}
