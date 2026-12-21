import { useEffect } from 'react'
import { RefreshCw } from 'lucide-react'
import { leave, stay, useExitGuard } from '../lib/exitGuard'
import { getToken } from '../lib/google'
import { hasUnsyncedChanges, signInAgain, syncNow, useSyncStatus } from '../lib/sync'
import { showToast } from '../lib/toast'
import { Sheet, btnPrimary, btnSecondary } from './ui'

const LEAVING = 'tbg.syncThenLeave'
const DONE = 'Synced. You can close the app now.'

/** Asks to sync when Back is about to close the app and there are changes that haven't been synced. */
export function ExitPrompt() {
  const asking = useExitGuard()
  const sync = useSyncStatus()
  const busy = sync.phase === 'syncing'

  useEffect(() => {
    if (sync.phase !== 'idle' || hasUnsyncedChanges()) return
    // It synced while the question was open, or just now after signing in to Google from it.
    const returned = sessionStorage.getItem(LEAVING)
    sessionStorage.removeItem(LEAVING)
    if (!asking && !returned) return
    if (asking) stay()
    showToast(DONE, 'success')
  }, [asking, sync])

  const syncFirst = () => {
    if (getToken()) return void syncNow()
    sessionStorage.setItem(LEAVING, '1')
    signInAgain(undefined, true)
  }

  return (
    <Sheet open={asking} onClose={stay} title="Sync before you go?">
      <p className="text-sm text-slate-500 dark:text-slate-400">Your latest changes are only on this device.</p>
      {sync.phase === 'error' && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{sync.error}</p>}
      <div className="mt-4 flex gap-2">
        <button onClick={() => leave(() => showToast('Press back once more to close.', 'info'))} className={`${btnSecondary} flex-1`}>Exit</button>
        <button onClick={syncFirst} disabled={busy} className={`${btnPrimary} flex-1`}>
          <RefreshCw size={18} className={busy ? 'animate-spin' : ''} /> {busy ? 'Syncing…' : 'Sync now'}
        </button>
      </div>
    </Sheet>
  )
}
