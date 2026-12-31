import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { LockScreen } from './components/LockScreen'
import { ExitPrompt } from './components/ExitPrompt'
import { checkBudgetAlerts, checkCardAlerts, checkDueReminders } from './lib/alerts'
import { getLock, useLockSetting } from './lib/lock'
import Data from './screens/Data'
import Import from './screens/Import'
import Security from './screens/Security'
import { BottomNav } from './components/Nav'
import { holdMessages } from './lib/ask'
import { currentMonth } from './lib/dates'
import { switchTab, useRoute } from './lib/router'
import { chooseType } from './lib/addType'
import { AddSheet } from './components/AddSheet'
import type { EntryType } from './lib/db'
import Accounts from './screens/Accounts'
import Budgets from './screens/Budgets'
import Categories from './screens/Categories'
import Insights from './screens/Insights'
import RecurringScreen from './screens/Recurring'
import { runRecurring } from './lib/recurring'
import { justSignedIn } from './lib/google'
import { whenSynced } from './lib/sync'
import SyncScreen from './screens/Sync'
import AccountActivity from './screens/AccountActivity'
import Home from './screens/Home'
import Settings from './screens/Settings'
import TransactionForm from './screens/TransactionForm'
import Transactions from './screens/Transactions'
import TripScreen from './screens/TripScreen'

export default function App() {
  const route = useRoute()
  const [month, setMonthState] = useState(() => sessionStorage.getItem('tbg.month') || currentMonth())
  const setMonth = (m: string) => {
    setMonthState(m)
    sessionStorage.setItem('tbg.month', m)
  }
  const lockSetting = useLockSetting()
  const lock = lockSetting ? getLock() : null
  // Coming straight back from Google sign-in the user just started: don't ask for the PIN again.
  const [locked, setLocked] = useState(() => !!getLock() && !justSignedIn)
  const unlock = useCallback(() => setLocked(false), [])
  const lockShowing = locked && !!lock
  useLayoutEffect(() => holdMessages(lockShowing), [lockShowing])

  useEffect(() => {
    // Re-lock after the app has been in the background for the chosen time.
    let hiddenAt = 0
    const onVisibility = () => {
      const l = getLock()
      if (!l) return
      if (document.visibilityState === 'hidden') hiddenAt = Date.now()
      else if (hiddenAt && Date.now() - hiddenAt >= l.after * 1000) setLocked(true)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  useEffect(() => {
    // Ask Chrome not to evict our data under storage pressure (granted automatically for installed apps).
    navigator.storage?.persist?.()
    // Create any recurring transactions that came due, now and whenever the app comes back to the foreground.
    const run = () => {
      if (document.visibilityState === 'visible')
        whenSynced()
          .then(runRecurring)
          .then((created) => (created > 0 ? checkBudgetAlerts() : checkCardAlerts()))
          .then(checkDueReminders)
          .catch(console.error)
    }
    run()
    document.addEventListener('visibilitychange', run)
    return () => document.removeEventListener('visibilitychange', run)
  }, [])

  useEffect(() => {
    // The app icon's Add shortcut: Home, with the question of what to add.
    if (route !== '/add') return
    switchTab('/')
    chooseType()
  }, [route])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [route])

  const monthProps = { month, setMonth }
  const edit = route.match(/^\/edit\/(\d+)$/)
  const accountView = route.match(/^\/accounts\/(\d+)$/)
  let screen
  let isTab = true
  const add = route.match(/^\/add\/(expense|income|transfer)$/)
  const addTrip = route.match(/^\/add\/trip\/(\d+)$/)
  const tripView = route.match(/^\/trips\/(\d+)(\/past)?$/)
  const payback = route.match(/^\/add\/payback\/(\d+)\/(\d+)\/(\d+)$/)
  if (payback) (screen = <TransactionForm payBack={{ from: Number(payback[1]), to: Number(payback[2]), amount: Number(payback[3]) }} />), (isTab = false)
  else if (addTrip) (screen = <TransactionForm tripId={Number(addTrip[1])} />), (isTab = false)
  else if (tripView) (screen = <TripScreen key={route} id={Number(tripView[1])} past={!!tripView[2]} />), (isTab = false)
  else if (add) (screen = <TransactionForm startType={add[1] as EntryType} />), (isTab = false)
  else if (edit) (screen = <TransactionForm id={Number(edit[1])} />), (isTab = false)
  else if (accountView) (screen = <AccountActivity key={accountView[1]} id={Number(accountView[1])} />), (isTab = false)
  else if (route === '/settings/categories') (screen = <Categories />), (isTab = false)
  else if (route === '/settings/accounts') (screen = <Accounts />), (isTab = false)
  else if (route === '/settings/recurring') (screen = <RecurringScreen />), (isTab = false)
  else if (route === '/settings/data') (screen = <Data />), (isTab = false)
  else if (route === '/settings/import') (screen = <Import />), (isTab = false)
  else if (route === '/settings/security') (screen = <Security />), (isTab = false)
  else if (route === '/settings/sync') (screen = <SyncScreen />), (isTab = false)
  else if (route === '/insights') screen = <Insights {...monthProps} />
  else if (route === '/transactions') screen = <Transactions {...monthProps} />
  else if (route === '/budgets') screen = <Budgets {...monthProps} />
  else if (route === '/settings') screen = <Settings />
  else screen = <Home {...monthProps} />

  // Adding or editing a transaction rises in from below.
  const rises = !!add || !!addTrip || !!edit || !!payback
  if (locked && lock) return <LockScreen length={lock.length} onUnlock={unlock} />

  return (
    <div className="min-h-dvh">
      <ExitPrompt />
      <AddSheet />
      <main
        key={rises ? route : 'tabs'}
        className={`relative mx-auto max-w-lg ${isTab ? 'pb-[calc(env(safe-area-inset-bottom)+6.25rem)]' : 'pb-8'} ${rises ? 'animate-[rise-in_0.32s_cubic-bezier(0.2,0.8,0.2,1)]' : ''}`}
      >
        {screen}
      </main>
      {isTab && <BottomNav route={route === '/' || !route ? '/' : route} />}
    </div>
  )
}
