import { useEffect, useMemo, useState } from 'react'
import { Bell, ChevronRight, Cloud, DatabaseBackup, HardDrive, Lock, Repeat, Tags, Wallet } from 'lucide-react'
import { Card, Header, SectionTitle, inputCls } from '../components/ui'
import { navigate } from '../lib/router'
import { alertsEnabled, phoneNotificationsOn, setAlertsEnabled, setPhoneNotifications, useAlertSettings } from '../lib/alerts'
import { lastBackupAt } from '../lib/backup'
import { getLock, useLockSetting } from '../lib/lock'
import { showToast } from '../lib/toast'
import { backupAgeLabel } from './Data'
import { isConnected, lastSyncAt, syncAgeLabel, useSyncStatus } from '../lib/sync'
import { currencyOptions, setCurrency, useCurrency } from '../lib/settings'

export default function Settings() {
  const currency = useCurrency()
  useAlertSettings()
  useLockSetting()
  const sync = useSyncStatus()
  const synced = isConnected()
  const syncLabel = !synced
    ? 'Off · use your data on more than one device'
    : sync.phase === 'signin'
      ? 'Signed out · tap to sign back in'
      : sync.phase === 'error'
        ? 'Problem syncing · tap for details'
        : sync.phase === 'syncing'
          ? 'Syncing…'
          : syncAgeLabel(lastSyncAt())
  const backupAge = lastBackupAt()
  const backupStale = !backupAge || Date.now() - backupAge > 30 * 86_400_000
  const options = useMemo(() => currencyOptions(), [])
  const [storage, setStorage] = useState<{ persisted: boolean; used?: number } | null>(null)

  useEffect(() => {
    ;(async () => {
      const persisted = (await navigator.storage?.persisted?.()) ?? false
      const est = await navigator.storage?.estimate?.()
      setStorage({ persisted, used: est?.usage })
    })()
  }, [])

  const askPersist = async () => {
    const persisted = (await navigator.storage?.persist?.()) ?? false
    setStorage((s) => ({ ...s, persisted }))
  }

  const row = 'flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50'

  return (
    <>
      <Header title="Settings" />
      <div className="space-y-5 px-4">
        <div>
          <SectionTitle>General</SectionTitle>
          <Card className="p-4">
            <label htmlFor="currency" className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Currency</label>
            <select id="currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className={inputCls}>
              {options.map((o) => (
                <option key={o.code} value={o.code}>{o.code} · {o.name}</option>
              ))}
            </select>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Changes how amounts are shown. It doesn't convert existing amounts.</p>
          </Card>
        </div>

        <div>
          <SectionTitle>Manage</SectionTitle>
          <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
            <button className={row} onClick={() => navigate('/settings/categories')}>
              <Tags size={20} className="text-emerald-600" />
              <span className="flex-1 font-medium">Categories</span>
              <ChevronRight size={18} className="text-slate-400" />
            </button>
            <button className={row} onClick={() => navigate('/settings/recurring')}>
              <Repeat size={20} className="text-emerald-600" />
              <span className="flex-1 font-medium">Recurring</span>
              <ChevronRight size={18} className="text-slate-400" />
            </button>
            <button className={row} onClick={() => navigate('/settings/accounts')}>
              <Wallet size={20} className="text-emerald-600" />
              <span className="flex-1 font-medium">Accounts</span>
              <ChevronRight size={18} className="text-slate-400" />
            </button>
          </Card>
        </div>

        <div>
          <SectionTitle>Your data</SectionTitle>
          <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
            <button className={row} onClick={() => navigate('/settings/sync')}>
              <Cloud size={20} className="text-emerald-600" />
              <span className="flex-1">
                <span className="block font-medium">Google Drive sync</span>
                <span className={`block text-sm ${synced && (sync.phase === 'signin' || sync.phase === 'error') ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}>{syncLabel}</span>
              </span>
              <ChevronRight size={18} className="text-slate-400" />
            </button>
            <button className={row} onClick={() => navigate('/settings/data')}>
              <DatabaseBackup size={20} className="text-emerald-600" />
              <span className="flex-1">
                <span className="block font-medium">Backup &amp; import</span>
                <span className={`block text-sm ${backupStale ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}>{backupAgeLabel(backupAge)}</span>
              </span>
              <ChevronRight size={18} className="text-slate-400" />
            </button>
            <div className="flex items-start gap-3 px-4 py-3.5 text-sm">
              <HardDrive size={20} className="mt-0.5 shrink-0 text-emerald-600" />
              <div>
                <p className="font-medium">{synced ? 'Stored on this device and in your Google Drive' : 'Stored only on this device'}</p>
                <p className="mt-1 text-slate-500 dark:text-slate-400">
                  {synced
                    ? 'No other server is involved. Backups are still a good idea, in case something goes wrong with sync.'
                    : "Nothing is sent to a server. Clearing this site's data in Chrome erases it, so keep a recent backup."}
                </p>
                {storage && (
                  <p className="mt-2 text-slate-500 dark:text-slate-400">
                    Protected storage:{' '}
                    {storage.persisted ? (
                      <span className="font-medium text-emerald-600 dark:text-emerald-400">On</span>
                    ) : (
                      <button onClick={askPersist} className="font-medium text-amber-600 underline dark:text-amber-400">Off, turn on</button>
                    )}
                    {storage.used !== undefined && ` · ${(storage.used / 1024).toFixed(0)} KB used`}
                  </p>
                )}
              </div>
            </div>
          </Card>
        </div>

        <div>
          <SectionTitle>Privacy &amp; alerts</SectionTitle>
          <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
            <button className={row} onClick={() => navigate('/settings/security')}>
              <Lock size={20} className="text-emerald-600" />
              <span className="flex-1 font-medium">App lock</span>
              <span className="text-sm text-slate-500 dark:text-slate-400">{getLock() ? 'On' : 'Off'}</span>
              <ChevronRight size={18} className="text-slate-400" />
            </button>
            <div className="flex items-center gap-3 px-4 py-3.5">
              <Bell size={20} className="shrink-0 text-emerald-600" />
              <span className="flex-1">
                <span className="block font-medium">Budget alerts</span>
                <span className="block text-sm text-slate-500 dark:text-slate-400">When a category reaches 80% and 100%</span>
              </span>
              <Switch label="Budget alerts" on={alertsEnabled()} onChange={setAlertsEnabled} />
            </div>
            {alertsEnabled() && (
              <div className="flex items-center gap-3 px-4 py-3.5">
                <span className="size-5 shrink-0" />
                <span className="flex-1">
                  <span className="block font-medium">Also as phone notifications</span>
                  <span className="block text-sm text-slate-500 dark:text-slate-400">Sent while you're using the app</span>
                </span>
                <Switch
                  label="Phone notifications"
                  on={phoneNotificationsOn()}
                  onChange={async (on) => {
                    const r = await setPhoneNotifications(on)
                    if (r === 'denied') showToast('Notifications are blocked. Allow them for this app in Android Settings → Apps → Chrome, or the TBG Finance app → Notifications.', 'warning', 9000)
                    if (r === 'unsupported') showToast("This browser doesn't support notifications.", 'warning')
                  }}
                />
              </div>
            )}
          </Card>
        </div>

        <p className="pb-4 text-center text-xs text-slate-400">TBG Finance v{__APP_VERSION__}</p>
      </div>
    </>
  )
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'}`}
    >
      <span className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-all ${on ? 'left-[1.375rem]' : 'left-0.5'}`} />
    </button>
  )
}
