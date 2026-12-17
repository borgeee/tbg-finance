import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Plus } from 'lucide-react'
import { Card, Header, Sheet, btnDanger, btnPrimary, btnSecondary, inputCls } from '../components/ui'
import { db, type Account, removeRecord } from '../lib/db'
import { useAccounts } from '../lib/hooks'

export default function Accounts() {
  const accounts = useAccounts()
  const [draft, setDraft] = useState<Partial<Account> | null>(null)
  return (
    <>
      <Header
        title="Accounts"
        back="/settings"
        right={
          <button aria-label="Add account" onClick={() => setDraft({ name: '', icon: '👛' })} className="rounded-full p-2 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40">
            <Plus size={22} />
          </button>
        }
      />
      <div className="space-y-3 px-4">
        <p className="px-1 text-sm text-slate-500 dark:text-slate-400">Where the money comes from or goes, such as cash, a bank account or a card.</p>
        <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
          {accounts?.map((a) => (
            <button key={a.id} onClick={() => setDraft(a)} className={`flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 ${a.archived ? 'opacity-50' : ''}`}>
              <span className="text-xl">{a.icon}</span>
              <span className="flex-1 font-medium">{a.name}</span>
              {a.archived && <span className="text-xs text-slate-500">Hidden</span>}
            </button>
          ))}
        </Card>
      </div>
      <Sheet open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'Edit account' : 'New account'}>
        {draft && <AccountForm key={draft.id ?? 'new'} draft={draft} onClose={() => setDraft(null)} />}
      </Sheet>
    </>
  )
}

function AccountForm({ draft, onClose }: { draft: Partial<Account>; onClose: () => void }) {
  const [name, setName] = useState(draft.name ?? '')
  const [icon, setIcon] = useState(draft.icon ?? '👛')
  const [error, setError] = useState('')
  const used = useLiveQuery(() => (draft.id ? db.transactions.where('accountId').equals(draft.id).count() : 0), [draft.id]) ?? 0

  const save = async () => {
    if (!name.trim()) return setError('Give it a name.')
    const data = { name: name.trim(), icon: icon.trim() || '👛' }
    if (draft.id) await db.accounts.update(draft.id, data)
    else await db.accounts.add(data)
    onClose()
  }

  const remove = async () => {
    if (!draft.id) return
    if (draft.archived || used > 0) await db.accounts.update(draft.id, { archived: !draft.archived })
    else {
      if (!confirm(`Delete "${draft.name}"? This cannot be undone.`)) return
      await removeRecord('accounts', draft.id)
    }
    onClose()
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className="space-y-4">
      <div className="flex gap-3">
        <label className="w-20">
          <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Icon</span>
          <input value={icon} onChange={(e) => setIcon(e.target.value)} maxLength={4} aria-label="Icon (emoji)" className={`${inputCls} text-center text-xl`} />
        </label>
        <label className="flex-1">
          <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Name</span>
          <input autoFocus={!draft.id} value={name} onChange={(e) => { setName(e.target.value); setError('') }} maxLength={30} className={inputCls} />
        </label>
      </div>
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <div className="flex gap-2">
        {draft.id && (
          <button type="button" onClick={remove} className={draft.archived ? btnSecondary : btnDanger}>
            {draft.archived ? 'Unhide' : used > 0 ? 'Hide' : 'Delete'}
          </button>
        )}
        <button type="submit" className={`${btnPrimary} flex-1`}>Save</button>
      </div>
    </form>
  )
}
