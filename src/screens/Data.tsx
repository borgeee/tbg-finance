import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight, Download, FileSpreadsheet, FileUp, Share2, Upload } from 'lucide-react'
import { Card, Header, SectionTitle, Sheet, btnPrimary, btnSecondary } from '../components/ui'
import { canShareFiles, createBackupFile, createCsvFile, lastBackupAt, markBackedUp, parseBackup, restoreBackup, saveFile, type BackupFile } from '../lib/backup'
import { db } from '../lib/db'
import { navigate } from '../lib/router'
import { showToast } from '../lib/toast'
import { isConnected } from '../lib/sync'

export function backupAgeLabel(at: number) {
  if (!at) return 'Never backed up'
  const days = Math.floor((Date.now() - at) / 86_400_000)
  return `Last backup ${days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}`
}

export default function Data() {
  const count = useLiveQuery(() => db.transactions.count(), [])
  const [last, setLast] = useState(lastBackupAt())
  const [pending, setPending] = useState<BackupFile | null>(null)
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const share = canShareFiles()

  const backup = async (how: 'share' | 'download') => {
    try {
      const result = await saveFile(await createBackupFile(how === 'share' ? 'txt' : 'json'), how)
      if (result === 'cancelled') return
      markBackedUp()
      setLast(lastBackupAt())
      if (result === 'shared') showToast('Backup shared.', 'success')
      else if (how === 'share') showToast("Your phone didn't allow sharing, so the backup was saved to Downloads instead. You can upload it to Google Drive from the Files app.", 'warning', 9000)
      else showToast('Backup saved to your Downloads.', 'success')
    } catch (e) {
      showToast(`Couldn't create the backup: ${(e as Error).message}`, 'error')
    }
  }

  const exportCsv = async () => {
    try {
      const result = await saveFile(await createCsvFile(), share ? 'share' : 'download')
      if (result !== 'cancelled') showToast(result === 'shared' ? 'Spreadsheet shared.' : 'Spreadsheet saved to your Downloads.', 'success')
    } catch (e) {
      showToast(`Couldn't export: ${(e as Error).message}`, 'error')
    }
  }

  const pickRestore = async (file?: File) => {
    if (!file) return
    try {
      setPending(parseBackup(await file.text()))
    } catch (e) {
      showToast((e as Error).message, 'error', 7000)
    } finally {
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  const restore = async () => {
    if (!pending) return
    setBusy(true)
    try {
      await restoreBackup(pending)
      showToast(`Restored ${pending.transactions.length} transactions.`, 'success')
      setPending(null)
    } catch (e) {
      showToast(`Restore failed, nothing was changed: ${(e as Error).message}`, 'error', 8000)
    } finally {
      setBusy(false)
    }
  }

  const row = 'flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50'

  return (
    <>
      <Header title="Backup & import" back="/settings" />
      <div className="space-y-5 px-4">
        <div>
          <SectionTitle>Backup</SectionTitle>
          <Card className="p-4">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Your data only lives on this phone. A backup file holds everything: transactions, budgets, categories, accounts and repeats.
              Keep it somewhere safe, such as Google Drive. You can also use it to copy your data to another device.
            </p>
            <p className={`mt-3 text-sm font-medium ${last && Date.now() - last < 30 * 86_400_000 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              {backupAgeLabel(last)}
              {count !== undefined && <span className="font-normal text-slate-500 dark:text-slate-400"> · {count} transactions</span>}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {share && (
                <button onClick={() => backup('share')} className={`${btnPrimary} flex-1`}>
                  <Share2 size={18} /> Share backup
                </button>
              )}
              <button onClick={() => backup('download')} className={`${share ? btnSecondary : btnPrimary} flex-1`}>
                <Download size={18} /> Save to phone
              </button>
            </div>
            {share && (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Shared backups are named <b>.txt</b> because Android only shares certain file types. It's still your complete backup and restores the same way.
              </p>
            )}
          </Card>
        </div>

        <div>
          <SectionTitle>More</SectionTitle>
          <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
            <button className={row} onClick={() => fileInput.current?.click()}>
              <Upload size={20} className="text-emerald-600" />
              <span className="flex-1">
                <span className="block font-medium">Restore from backup</span>
                <span className="block text-sm text-slate-500 dark:text-slate-400">Replaces the data on this device</span>
              </span>
            </button>
            <button className={row} onClick={exportCsv}>
              <FileSpreadsheet size={20} className="text-emerald-600" />
              <span className="flex-1">
                <span className="block font-medium">Export to spreadsheet</span>
                <span className="block text-sm text-slate-500 dark:text-slate-400">Transactions as a CSV file</span>
              </span>
            </button>
            <button className={row} onClick={() => navigate('/settings/import')}>
              <FileUp size={20} className="text-emerald-600" />
              <span className="flex-1">
                <span className="block font-medium">Import bank statement</span>
                <span className="block text-sm text-slate-500 dark:text-slate-400">Add transactions from your bank's CSV</span>
              </span>
              <ChevronRight size={18} className="text-slate-400" />
            </button>
          </Card>
          <input ref={fileInput} type="file" accept=".json,.txt,application/json,text/plain" className="hidden" onChange={(e) => pickRestore(e.target.files?.[0])} />
        </div>
      </div>

      <Sheet open={!!pending} onClose={() => !busy && setPending(null)} title="Restore this backup?">
        {pending && (
          <div className="space-y-4 text-sm">
            <p>
              Backup from <b>{new Date(pending.exportedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</b> with{' '}
              <b>{pending.transactions.length} transactions</b>, {pending.categories.length} categories and {pending.recurring.length} repeats.
            </p>
            <p className="rounded-xl bg-amber-50 p-3 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              This <b>replaces everything</b> on this device{count ? ` (${count} transactions)` : ''}. It can't be undone, so save a backup of the current data first if you might need it.
              {isConnected() && ' Because sync is on, Google Drive and your other devices will be changed to match this backup too.'}
            </p>
            <div className="flex gap-2">
              <button disabled={busy} onClick={() => setPending(null)} className={`${btnSecondary} flex-1`}>Cancel</button>
              <button disabled={busy} onClick={restore} className={`${btnPrimary} flex-1 !bg-rose-600 hover:!bg-rose-700`}>{busy ? 'Restoring…' : 'Replace my data'}</button>
            </div>
          </div>
        )}
      </Sheet>
    </>
  )
}
