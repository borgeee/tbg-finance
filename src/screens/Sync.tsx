import { ask } from '../lib/ask'
import { useEffect, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { AlertTriangle, CalendarClock, Cloud, CloudOff, FolderLock, RefreshCw, Smartphone, Timer } from 'lucide-react'
import { Card, Header, Sheet, Switch, btnDanger, btnPrimary, btnSecondary } from '../components/ui'
import { db } from '../lib/db'
import { accountEmail, getToken, hasCalendarAccess } from '../lib/google'
import { calendarError, calendarState } from '../lib/calendar'
import { connect, connectCalendar, disconnect, disconnectCalendar, isConnected, lastSyncAt, signInAgain, syncAgeLabel, syncNow, useSyncStatus, type SyncMode } from '../lib/sync'
import { showToast } from '../lib/toast'

export default function SyncScreen() {
  const status = useSyncStatus()
  const connected = isConnected()
  const count = useLiveQuery(() => db.transactions.count(), [])
  const [disconnectOpen, setDisconnectOpen] = useState(false)
  const [deleteCopy, setDeleteCopy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [, tick] = useState(0)

  useEffect(() => {
    // Keep "Synced 2 min ago" current.
    const t = setInterval(() => tick((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])

  const sync = async () => {
    if (!getToken()) return signInAgain('/settings/sync')
    await syncNow()
  }

  const choose = async (mode: SyncMode) => {
    setBusy(true)
    await syncNow(mode)
    setBusy(false)
    showToast(mode === 'useDrive' ? 'This device now has your Google Drive data.' : 'Google Drive now has this device’s data.', 'success')
  }

  const cal = calendarState()
  const signedIn = !!getToken()
  const calendarLine = !cal.on
    ? 'Adds your bills with a due day, and notifies you 7, 3 and 1 days before and on the day, even when this app is closed.'
    : calendarError()
      ? calendarError()
      : signedIn && !hasCalendarAccess()
        ? 'Google still needs your permission.'
        : !signedIn
          ? 'On. Updates the next time you sync.'
          : 'On. When a bill is paid, this month’s remaining reminders stop.'
  const calendarTrouble = cal.on && (!!calendarError() || (signedIn && !hasCalendarAccess()))

  const toggleCalendar = async (on: boolean) => {
    if (!on && !(await ask({ title: 'Turn off calendar reminders?', text: 'This deletes the TBG Finance calendar and the reminders in it. Your other calendars are not affected.', yes: 'Turn off' }))) return
    if (!on && cal.id && !getToken()) return showToast('Tap Sync now to sign in first, then turn this off.', 'warning')
    setBusy(true)
    try {
      await (on ? connectCalendar() : disconnectCalendar())
    } catch (e) {
      showToast(`Couldn't update Google Calendar: ${(e as Error).message}`, 'error', 8000)
    } finally {
      setBusy(false)
    }
  }

  const doDisconnect = async () => {
    setBusy(true)
    try {
      await disconnect({ deleteDriveCopy: deleteCopy })
      showToast(deleteCopy ? 'Disconnected, and the copy in Google Drive was deleted.' : 'Disconnected from Google Drive.', 'success')
      setDisconnectOpen(false)
    } catch (e) {
      showToast(`Couldn't disconnect: ${(e as Error).message}`, 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!connected)
    return (
      <>
        <Header title="Google Drive sync" back="/settings" />
        <div className="space-y-4 px-4">
          <Card className="space-y-4 p-5 text-sm">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-2xl bg-primary text-white">
                <Cloud size={22} />
              </span>
              <p className="text-base font-semibold">Use TBG Finance on your phone and laptop</p>
            </div>
            <Point icon={<FolderLock size={18} />}>
              Your data is kept in a <b>private TBG Finance folder</b> in your own Google Drive. It doesn't appear among your files, and only this app can open it.
            </Point>
            <Point icon={<Smartphone size={18} />}>Changes sync automatically while the app is open, in both directions.</Point>
            <Point icon={<Timer size={18} />}>
              Google signs the app out after about an hour. When that happens, tap <b>Sync</b> to sign back in, usually without a password.
            </Point>
            <button onClick={connect} className={`${btnPrimary} w-full`}>
              <Cloud size={18} /> Connect Google Drive
            </button>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Google will say it hasn't verified this app. That's expected for your own personal app: tap <b>Continue</b>.
            </p>
          </Card>
        </div>
      </>
    )

  const phase = status.phase
  const line =
    phase === 'syncing'
      ? 'Syncing…'
      : phase === 'signin'
        ? 'Google has signed the app out. Tap Sync to sign back in.'
        : phase === 'error'
          ? status.error
          : phase === 'choose'
            ? 'Choose which data to keep below.'
            : syncAgeLabel(lastSyncAt())

  return (
    <>
      <Header title="Google Drive sync" back="/settings" />
      <div className="space-y-4 px-4">
        <Card className="space-y-4 p-5">
          <div className="flex items-start gap-3">
            <span className={`grid size-11 shrink-0 place-items-center rounded-2xl text-white ${phase === 'error' ? 'bg-rose-600' : phase === 'signin' ? 'bg-amber-500' : 'bg-primary'}`}>
              {phase === 'error' ? <AlertTriangle size={22} /> : phase === 'signin' ? <CloudOff size={22} /> : <Cloud size={22} />}
            </span>
            <div className="min-w-0">
              <p className="font-semibold">Connected to Google Drive</p>
              {accountEmail() && <p className="truncate text-sm text-slate-500 dark:text-slate-400">{accountEmail()}</p>}
              <p className={`mt-1 text-sm ${phase === 'error' ? 'text-rose-600 dark:text-rose-400' : phase === 'signin' ? 'text-amber-700 dark:text-amber-400' : 'text-slate-600 dark:text-slate-300'}`} aria-live="polite">
                {line}
              </p>
            </div>
          </div>
          <button onClick={sync} disabled={phase === 'syncing' || phase === 'choose'} className={`${btnPrimary} w-full`}>
            <RefreshCw size={18} className={phase === 'syncing' ? 'animate-spin' : ''} /> {phase === 'syncing' ? 'Syncing…' : 'Sync now'}
          </button>
        </Card>

        <p className="px-1 text-sm text-slate-500 dark:text-slate-400">
          Syncs automatically when you open the app and a few seconds after each change. If two devices change the same entry, the most recent change is kept.
        </p>

        <Card className="space-y-3 p-5">
          <div className="flex items-center gap-3">
            <CalendarClock size={20} className="shrink-0 text-accent" />
            <span className="flex-1 font-medium">Bill reminders in Google Calendar</span>
            <Switch label="Bill reminders in Google Calendar" on={cal.on} onChange={(on) => !busy && phase !== 'syncing' && toggleCalendar(on)} />
          </div>
          <p className={`text-sm ${calendarTrouble ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}>{calendarLine}</p>
          {cal.on && signedIn && !hasCalendarAccess() && (
            <button onClick={() => toggleCalendar(true)} className={`${btnSecondary} w-full`}>Allow in Google</button>
          )}
          {!cal.on && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              The app makes its own TBG Finance calendar. It can't see or change your other calendars.
            </p>
          )}
        </Card>

        <button onClick={() => setDisconnectOpen(true)} className={`${btnSecondary} w-full`}>
          Disconnect
        </button>
      </div>

      <Sheet open={phase === 'choose'} onClose={() => !busy && disconnect()} title="Google Drive already has your data">
        <div className="space-y-3 text-sm">
          <p>Your other device has already saved TBG Finance data to Google Drive. Which data should both devices use from now on?</p>
          <button disabled={busy} onClick={() => choose('useDrive')} className="w-full rounded-2xl p-4 text-left ring-1 ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800">
            <span className="block font-semibold">Use the data in Google Drive</span>
            <span className="mt-1 block text-slate-500 dark:text-slate-400">
              Recommended if your other device is the one you've been using. Replaces what's on this device{count ? ` (${count} transactions)` : ''}.
            </span>
          </button>
          <button disabled={busy} onClick={() => choose('useDevice')} className="w-full rounded-2xl p-4 text-left ring-1 ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800">
            <span className="block font-semibold">Use this device's data</span>
            <span className="mt-1 block text-slate-500 dark:text-slate-400">Replaces the copy in Google Drive, and your other device gets this data next time it syncs.</span>
          </button>
          <button disabled={busy} onClick={() => disconnect()} className={`${btnSecondary} w-full`}>
            {busy ? 'Working…' : 'Cancel and disconnect'}
          </button>
        </div>
      </Sheet>

      <Sheet open={disconnectOpen} onClose={() => !busy && setDisconnectOpen(false)} title="Disconnect Google Drive?">
        <div className="space-y-4 text-sm">
          <p>This device stops syncing. Your data stays on this device{deleteCopy ? '' : ' and in Google Drive'}.</p>
          <label className="flex items-start gap-3 rounded-xl p-3 ring-1 ring-slate-200 dark:ring-slate-700">
            <input type="checkbox" checked={deleteCopy} onChange={(e) => setDeleteCopy(e.target.checked)} className="mt-0.5 size-4 accent-rose-600" />
            <span>
              Also delete the copy in Google Drive
              <span className="block text-slate-500 dark:text-slate-400">Use this to remove your data from Google. A device that is still connected will save its own copy back next time it syncs. This can't be undone.</span>
            </span>
          </label>
          <div className="flex gap-2">
            <button disabled={busy} onClick={() => setDisconnectOpen(false)} className={`${btnSecondary} flex-1`}>
              Cancel
            </button>
            <button disabled={busy} onClick={doDisconnect} className={`${btnDanger} flex-1`}>
              {busy ? 'Disconnecting…' : 'Disconnect'}
            </button>
          </div>
        </div>
      </Sheet>
    </>
  )
}

function Point({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 shrink-0 text-accent">{icon}</span>
      <p className="text-slate-600 dark:text-slate-300">{children}</p>
    </div>
  )
}
