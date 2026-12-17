import { useEffect, useState } from 'react'
import { BottomNav } from './components/Nav'
import { currentMonth } from './lib/dates'
import { useRoute } from './lib/router'
import Accounts from './screens/Accounts'
import Budgets from './screens/Budgets'
import Categories from './screens/Categories'
import Insights from './screens/Insights'
import RecurringScreen from './screens/Recurring'
import { runRecurring } from './lib/recurring'
import Home from './screens/Home'
import Settings from './screens/Settings'
import TransactionForm from './screens/TransactionForm'
import Transactions from './screens/Transactions'

export default function App() {
  const route = useRoute()
  const [month, setMonth] = useState(currentMonth())

  useEffect(() => {
    // Ask Chrome not to evict our data under storage pressure (granted automatically for installed apps).
    navigator.storage?.persist?.()
    // Create any recurring transactions that came due, now and whenever the app comes back to the foreground.
    const run = () => {
      if (document.visibilityState === 'visible') runRecurring().catch(console.error)
    }
    run()
    document.addEventListener('visibilitychange', run)
    return () => document.removeEventListener('visibilitychange', run)
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [route])

  const monthProps = { month, setMonth }
  const edit = route.match(/^\/edit\/(\d+)$/)
  let screen
  let isTab = true
  if (route === '/add') (screen = <TransactionForm />), (isTab = false)
  else if (edit) (screen = <TransactionForm id={Number(edit[1])} />), (isTab = false)
  else if (route === '/settings/categories') (screen = <Categories />), (isTab = false)
  else if (route === '/settings/accounts') (screen = <Accounts />), (isTab = false)
  else if (route === '/settings/recurring') (screen = <RecurringScreen />), (isTab = false)
  else if (route === '/insights') screen = <Insights {...monthProps} />
  else if (route === '/transactions') screen = <Transactions {...monthProps} />
  else if (route === '/budgets') screen = <Budgets {...monthProps} />
  else if (route === '/settings') screen = <Settings />
  else screen = <Home {...monthProps} />

  return (
    <div className="min-h-dvh">
      <main className={`mx-auto max-w-lg ${isTab ? 'pb-36' : 'pb-8'}`}>{screen}</main>
      {isTab && <BottomNav route={route === '/' || !route ? '/' : route} />}
    </div>
  )
}
