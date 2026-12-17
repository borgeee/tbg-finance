import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Plus } from 'lucide-react'
import { Card, CategoryIcon, Header, Segmented, Sheet, btnDanger, btnPrimary, btnSecondary, inputCls } from '../components/ui'
import { db, type Category, type TxType, removeRecord } from '../lib/db'
import { useCategories } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { useCurrency } from '../lib/settings'

export const COLORS = ['#10b981', '#14b8a6', '#0ea5e9', '#6366f1', '#8b5cf6', '#d946ef', '#ec4899', '#f43f5e', '#ef4444', '#f97316', '#eab308', '#64748b']

type Draft = Partial<Category> & { kind: TxType }

export default function Categories() {
  const currency = useCurrency()
  const categories = useCategories()
  const [kind, setKind] = useState<TxType>('expense')
  const [draft, setDraft] = useState<Draft | null>(null)
  const list = categories?.filter((c) => c.kind === kind) ?? []

  return (
    <>
      <Header
        title="Categories"
        back="/settings"
        right={
          <button aria-label="Add category" onClick={() => setDraft({ kind, icon: '🏷️', color: COLORS[list.length % COLORS.length], name: '' })} className="rounded-full p-2 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40">
            <Plus size={22} />
          </button>
        }
      />
      <div className="space-y-4 px-4">
        <Segmented value={kind} onChange={setKind} options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }]} />
        <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
          {list.map((c) => (
            <button key={c.id} onClick={() => setDraft(c)} className={`flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 ${c.archived ? 'opacity-50' : ''}`}>
              <CategoryIcon icon={c.icon} color={c.color} size={36} />
              <span className="flex-1 truncate font-medium">{c.name}</span>
              {c.archived && <span className="text-xs text-slate-500">Hidden</span>}
              {c.budget ? <span className="text-sm tabular-nums text-slate-500 dark:text-slate-400">{formatMoney(c.budget, currency)}/mo</span> : null}
            </button>
          ))}
        </Card>
      </div>
      <Sheet open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'Edit category' : 'New category'}>
        {draft && <CategoryForm key={draft.id ?? 'new'} draft={draft} nextOrder={categories?.length ?? 0} onClose={() => setDraft(null)} />}
      </Sheet>
    </>
  )
}

function CategoryForm({ draft, nextOrder, onClose }: { draft: Draft; nextOrder: number; onClose: () => void }) {
  const [name, setName] = useState(draft.name ?? '')
  const [icon, setIcon] = useState(draft.icon ?? '🏷️')
  const [color, setColor] = useState(draft.color ?? COLORS[0])
  const [error, setError] = useState('')
  const used = useLiveQuery(() => (draft.id ? db.transactions.where('categoryId').equals(draft.id).count() : 0), [draft.id]) ?? 0

  const save = async () => {
    if (!name.trim()) return setError('Give it a name.')
    const data = { name: name.trim(), icon: icon.trim() || '🏷️', color }
    if (draft.id) await db.categories.update(draft.id, data)
    else await db.categories.add({ ...data, kind: draft.kind, order: nextOrder })
    onClose()
  }

  const remove = async () => {
    if (!draft.id) return
    if (draft.archived || used > 0) await db.categories.update(draft.id, { archived: !draft.archived })
    else {
      if (!confirm(`Delete "${draft.name}"? This cannot be undone.`)) return
      await removeRecord('categories', draft.id)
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
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-slate-600 dark:text-slate-300">Colour</legend>
        <div className="flex flex-wrap gap-2">
          {COLORS.map((c) => (
            <button type="button" key={c} aria-label={`Colour ${c}`} aria-pressed={c === color} onClick={() => setColor(c)} className={`size-9 rounded-full ring-offset-2 ring-offset-white dark:ring-offset-slate-900 ${c === color ? 'ring-2 ring-slate-900 dark:ring-white' : ''}`} style={{ backgroundColor: c }} />
          ))}
        </div>
      </fieldset>
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <div className="flex gap-2">
        {draft.id && (
          <button type="button" onClick={remove} className={draft.archived ? btnSecondary : btnDanger}>
            {draft.archived ? 'Unhide' : used > 0 ? 'Hide' : 'Delete'}
          </button>
        )}
        <button type="submit" className={`${btnPrimary} flex-1`}>Save</button>
      </div>
      {draft.id && !draft.archived && used > 0 && <p className="text-xs text-slate-500 dark:text-slate-400">This category has transactions, so it can be hidden but not deleted. Your history stays intact.</p>}
    </form>
  )
}
