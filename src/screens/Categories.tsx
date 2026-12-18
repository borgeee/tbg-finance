import { useRemembered, useRememberedSet } from '../lib/remember'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronDown, Pencil, Plus } from 'lucide-react'
import { Card, CategoryIcon, Header, Segmented, Sheet, btnDanger, btnPrimary, btnSecondary, inputCls } from '../components/ui'
import { db, type Category, type TxType, removeRecord } from '../lib/db'
import { useCategories } from '../lib/hooks'
import { formatMoney } from '../lib/money'
import { useCurrency } from '../lib/settings'
import { SortableList } from '../components/SortableList'
import { nextOrder, reorderCategories } from '../lib/reorder'
import { groupCategories } from '../lib/categories'

export const COLORS = ['#10b981', '#14b8a6', '#0ea5e9', '#6366f1', '#8b5cf6', '#d946ef', '#ec4899', '#f43f5e', '#ef4444', '#f97316', '#eab308', '#64748b']

type Draft = Partial<Category> & { kind: TxType }

export default function Categories() {
  const currency = useCurrency()
  const categories = useCategories()
  const [kind, setKind] = useRemembered<TxType>('categories.kind', 'expense')
  const [draft, setDraft] = useState<Draft | null>(null)
  /** Categories whose subcategories are showing (all collapsed to start). */
  const [open, setOpen] = useRememberedSet('open.categories')
  const toggle = (id: number) =>
    setOpen((s) => {
      const n = new Set(s)
      n.has(id) ? n.delete(id) : n.add(id)
      return n
    })
  const list = categories?.filter((c) => c.kind === kind) ?? []
  const groups = groupCategories(list)
  const addSub = (p: Category) => setDraft({ kind: p.kind, parentId: p.id, icon: p.icon, color: p.color, name: '' })
  const budgetTag = (c: Category) => (c.budget ? <span className="shrink-0 text-sm tabular-nums text-slate-500 dark:text-slate-400">{formatMoney(c.budget, currency)}/mo</span> : null)

  return (
    <>
      <Header
        title="Categories"
        back="/settings"
        right={
          <button aria-label="Add category" onClick={() => setDraft({ kind, icon: '🏷️', color: COLORS[list.length % COLORS.length], name: '' })} className="rounded-full p-2 text-accent hover:bg-soft">
            <Plus size={22} />
          </button>
        }
      />
      <div className="space-y-4 px-4">
        <Segmented value={kind} onChange={setKind} options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }]} />
        <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
          <SortableList items={groups.map((g) => g.category)} onReorder={reorderCategories} label={(c) => c.name}>
            {(c) => {
              const subs = groups.find((g) => g.category.id === c.id)?.subs ?? []
              const isOpen = open.has(c.id)
              return (
                <div>
                  <button
                    onClick={() => (subs.length ? toggle(c.id) : setDraft(c))}
                    aria-expanded={subs.length ? isOpen : undefined}
                    className={`flex w-full items-center gap-3 py-3 pl-1 pr-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 ${c.archived ? 'opacity-50' : ''}`}
                  >
                    <CategoryIcon icon={c.icon} color={c.color} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{c.name}</span>
                      {subs.length > 0 && <span className="block text-xs text-slate-500 dark:text-slate-400">{subs.length} {subs.length === 1 ? 'subcategory' : 'subcategories'}</span>}
                    </span>
                    {c.archived && <span className="text-xs text-slate-500">Hidden</span>}
                    {budgetTag(c)}
                    {subs.length > 0 && <ChevronDown size={18} className={`-mr-1 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />}
                  </button>
                  {subs.length > 0 && isOpen && (
                    <div className="border-t border-slate-100 dark:border-slate-800">
                      <SortableList items={subs} onReorder={reorderCategories} label={(s) => s.name}>
                        {(s) => (
                          <button onClick={() => setDraft(s)} className={`flex w-full items-center gap-3 py-2.5 pl-1 pr-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 ${s.archived ? 'opacity-50' : ''}`}>
                            <CategoryIcon icon={s.icon} color={s.color} size={30} />
                            <span className="min-w-0 flex-1 truncate text-sm font-medium">{s.name}</span>
                            {s.archived && <span className="text-xs text-slate-500">Hidden</span>}
                            {budgetTag(s)}
                          </button>
                        )}
                      </SortableList>
                      <div className="flex gap-2 border-t border-slate-100 py-2 pl-1 pr-4 dark:border-slate-800">
                        <button onClick={() => setDraft(c)} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-accent hover:bg-soft">
                          <Pencil size={14} /> Edit {c.name}
                        </button>
                        <button onClick={() => addSub(c)} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-accent hover:bg-soft">
                          <Plus size={14} /> Add a subcategory
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            }}
          </SortableList>
        </Card>
      </div>
      <Sheet
        open={!!draft}
        onClose={() => setDraft(null)}
        title={draft?.id ? (draft.parentId !== undefined ? 'Edit subcategory' : 'Edit category') : draft?.parentId !== undefined ? 'New subcategory' : 'New category'}
      >
        {draft && categories && (
          <CategoryForm
            key={`${draft.id ?? 'new'}-${draft.parentId ?? ''}`}
            draft={draft}
            categories={categories}
            currency={currency}
            nextOrder={nextOrder(categories)}
            onAddSub={addSub}
            onClose={() => setDraft(null)}
          />
        )}
      </Sheet>
    </>
  )
}

function CategoryForm({ draft, categories, currency, nextOrder, onAddSub, onClose }: {
  draft: Draft
  categories: Category[]
  currency: string
  nextOrder: number
  onAddSub: (parent: Category) => void
  onClose: () => void
}) {
  const parent = draft.parentId !== undefined ? categories.find((c) => c.id === draft.parentId) : undefined
  const hasSubs = !!draft.id && categories.some((c) => c.parentId === draft.id)
  const [name, setName] = useState(draft.name ?? '')
  const [icon, setIcon] = useState(draft.icon ?? '🏷️')
  const [color, setColor] = useState(draft.color ?? COLORS[0])
  const [error, setError] = useState('')
  /** Adding the first subcategory to a category that has a budget: ask what that budget is for. */
  const [asking, setAsking] = useState(false)
  const askAboutBudget = !draft.id && !!parent?.budget && parent.kind === 'expense' && !categories.some((c) => c.parentId === parent.id && !c.archived)
  const used = useLiveQuery(() => (draft.id ? db.transactions.where('categoryId').equals(draft.id).count() : 0), [draft.id]) ?? 0

  const save = async (budget?: 'keep' | 'move' | 'remove') => {
    if (!name.trim()) return setError('Give it a name.')
    if (askAboutBudget && !budget) return setAsking(true)
    const data = { name: name.trim(), icon: icon.trim() || '🏷️', color }
    if (draft.id) await db.categories.update(draft.id, data)
    else {
      const moved = budget === 'move' && parent?.budget ? { budget: parent.budget } : {}
      await db.categories.add({ ...data, ...moved, kind: draft.kind, order: nextOrder, ...(parent ? { parentId: parent.id } : {}) })
      if (parent && (budget === 'move' || budget === 'remove')) await db.categories.update(parent.id, { budget: undefined })
    }
    onClose()
  }

  if (asking && parent?.budget) {
    const amt = formatMoney(parent.budget, currency)
    const choice = 'flex w-full flex-col items-start gap-0.5 rounded-xl px-3 py-2.5 text-left ring-1 ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800/50'
    return (
      <div className="space-y-3">
        <p className="text-sm">
          {parent.icon} <b>{parent.name}</b> has a {amt} monthly budget. Now that it has subcategories, what should that budget be for?
        </p>
        <button type="button" onClick={() => save('keep')} className={choice}>
          <span className="font-medium">Keep it for general {parent.name}</span>
          <span className="text-xs text-slate-500 dark:text-slate-400">Only spending put on {parent.name} itself counts. {name.trim()} gets its own budget.</span>
        </button>
        <button type="button" onClick={() => save('move')} className={choice}>
          <span className="font-medium">Move it to {name.trim()}</span>
          <span className="text-xs text-slate-500 dark:text-slate-400">{name.trim()} gets the {amt}; {parent.name} has none of its own.</span>
        </button>
        <button type="button" onClick={() => save('remove')} className={choice}>
          <span className="font-medium">Remove it</span>
          <span className="text-xs text-slate-500 dark:text-slate-400">Set budgets on each subcategory instead.</span>
        </button>
        <button type="button" onClick={() => setAsking(false)} className={`${btnSecondary} w-full`}>Back</button>
      </div>
    )
  }

  const remove = async () => {
    if (!draft.id) return
    if (draft.archived || used > 0 || hasSubs) await db.categories.update(draft.id, { archived: !draft.archived })
    else {
      if (!confirm(`Delete "${draft.name}"? This cannot be undone.`)) return
      await removeRecord('categories', draft.id)
    }
    onClose()
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className="space-y-4">
      {parent && <p className="text-sm text-slate-500 dark:text-slate-400">A subcategory of {parent.icon} {parent.name}.</p>}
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
      <div className="flex flex-wrap gap-2">
        {draft.id && (
          <button type="button" onClick={remove} className={draft.archived ? btnSecondary : btnDanger}>
            {draft.archived ? 'Unhide' : used > 0 || hasSubs ? 'Hide' : 'Delete'}
          </button>
        )}
        {draft.id && !parent && !draft.archived && (
          <button type="button" onClick={() => onAddSub(draft as Category)} className={btnSecondary}>
            <Plus size={16} /> Add a subcategory
          </button>
        )}
        <button type="submit" className={`${btnPrimary} flex-1`}>Save</button>
      </div>
      {draft.id && !draft.archived && used > 0 && <p className="text-xs text-slate-500 dark:text-slate-400">This category has transactions, so it can be hidden but not deleted. Your history stays intact.</p>}
    </form>
  )
}
