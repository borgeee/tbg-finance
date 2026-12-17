import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, HardDrive, Repeat, Tags, Wallet } from 'lucide-react'
import { Card, Header, SectionTitle, inputCls } from '../components/ui'
import { navigate } from '../lib/router'
import { currencyOptions, setCurrency, useCurrency } from '../lib/settings'

export default function Settings() {
  const currency = useCurrency()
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
          <Card className="p-4">
            <div className="flex items-start gap-3">
              <HardDrive size={20} className="mt-0.5 shrink-0 text-emerald-600" />
              <div className="text-sm">
                <p className="font-medium">Stored only on this device</p>
                <p className="mt-1 text-slate-500 dark:text-slate-400">
                  Nothing is sent to a server. Clearing this site's data in Chrome erases it, so backups (coming in Phase 3) will matter.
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

        <p className="pb-4 text-center text-xs text-slate-400">TBG Finance v{__APP_VERSION__}</p>
      </div>
    </>
  )
}
