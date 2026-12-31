import { ask, tell } from '../lib/ask'
import { useRememberedSet } from '../lib/remember'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronDown, Pencil, Plus } from 'lucide-react'
import { Card, Header, RowIcon, SectionTitle, Sheet, btnDanger, btnPrimary, btnSecondary, inputCls, openedCls } from '../components/ui'
import { db, type Category, type TxType, removeRecord } from '../lib/db'
import { useAccounts, useCategories } from '../lib/hooks'
import { cardForBill } from '../lib/cards'
import { formatMoney } from '../lib/money'
import { useCurrency } from '../lib/settings'
import { Picker } from '../components/Picker'
import { FloatingAdd } from '../components/Nav'
import { ReorderTitle, useReordering } from '../components/ReorderTitle'
import { SortableList } from '../components/SortableList'
import { nextOrder, reorderCategories } from '../lib/reorder'
import { groupCategories } from '../lib/categories'

export const COLORS = ['#10b981', '#14b8a6', '#0ea5e9', '#6366f1', '#8b5cf6', '#d946ef', '#ec4899', '#f43f5e', '#ef4444', '#f97316', '#eab308', '#64748b']

type Draft = Partial<Category> & { kind: TxType }

export default function Categories() {
  const currency = useCurrency()
  const categories = useCategories()
  const accounts = useAccounts()
  /** A card's bill category (e.g. Mcc) holds the bill's due date, so it's tagged with its card. */
  const billFor = (id: number) => (accounts ? cardForBill(accounts, id) : undefined)
  const billTag = (id: number) => billFor(id) && <span className="block text-xs text-slate-500 dark:text-slate-400">Card bill · {billFor(id)!.name}</span>
  const [draft, setDraft] = useState<Draft | null>(null)
  /** Categories whose subcategories are showing (all collapsed to start). */
  const [open, setOpen] = useRememberedSet('open.categories')
  const toggle = (id: number) =>
    setOpen((s) => {
      const n = new Set(s)
      n.has(id) ? n.delete(id) : n.add(id)
      return n
    })
  const reordering = useReordering()
  const sections = (['expense', 'income'] as const)
    .map((kind) => ({ kind, title: kind === 'expense' ? 'Expense categories' : 'Income categories', list: categories?.filter((c) => c.kind === kind) ?? [] }))
    .filter((s) => s.list.length > 0)
    .map((s) => ({ ...s, groups: groupCategories(s.list) }))
  const addSub = (p: Category) => setDraft({ kind: p.kind, parentId: p.id, icon: p.icon, color: p.color, name: '' })

  return (
    <>
      <Header
        title="Categories"
        back="/settings"
      />
      <div className="space-y-4 px-4">
        {sections.map(({ kind, title, groups }, i) => (
        <div key={kind}>
        {/* One Reorder, on the first list, for both. */}
        {i === 0 ? <ReorderTitle title={title} mode={reordering} show={sections.some((s) => s.list.length > 1)} /> : <SectionTitle>{title}</SectionTitle>}
        <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
          <SortableList items={groups.map((g) => g.category)} mode={reordering} onReorder={reorderCategories} label={(c) => c.name}>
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
                    <RowIcon icon={c.icon} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{c.name}</span>
                      {subs.length > 0 && <span className="block text-xs text-slate-500 dark:text-slate-400">{subs.length} {subs.length === 1 ? 'subcategory' : 'subcategories'}</span>}
                      {billTag(c.id)}
                    </span>
                    {c.archived && <span className="text-xs text-slate-500">Hidden</span>}
                    {subs.length > 0 && <ChevronDown size={18} className={`-mr-1 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />}
                  </button>
                  {subs.length > 0 && isOpen && (
                    <div className={`${openedCls} ${reordering.on ? '-ml-10' : '-ml-3'}`}>
                      <SortableList items={subs} mode={reordering} onReorder={reorderCategories} label={(s) => s.name}>
                        {(s) => (
                          <button onClick={() => setDraft(s)} className={`flex w-full items-center gap-3 py-3 pl-1 pr-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 ${s.archived ? 'opacity-50' : ''}`}>
                            <RowIcon icon={s.icon} small />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium">{s.name}</span>
                              {billTag(s.id)}
                            </span>
                            {s.archived && <span className="text-xs text-slate-500">Hidden</span>}
                          </button>
                        )}
                      </SortableList>
                      <div className={`${reordering.on ? 'hidden' : 'flex'} justify-between gap-2 whitespace-nowrap border-t border-slate-100 px-2 py-2 dark:border-slate-800`}>
                        <button onClick={() => setDraft(c)} aria-label={`Edit ${c.name}`} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-accent hover:bg-soft">
                          <Pencil size={14} /> Edit
                        </button>
                        <button onClick={() => addSub(c)} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-accent hover:bg-soft">
                          <Plus size={14} /> Add subcategory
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
        ))}
      </div>
      <FloatingAdd label="Add category" onClick={() => setDraft({ kind: 'expense', icon: '🏷️', name: '' })} />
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
  const [kind, setKind] = useState(draft.kind)
  const [error, setError] = useState('')
  /** Adding the first subcategory to a category that has a budget: budgets go on subcategories, so it moves there. */
  const moveBudget = !draft.id && !!parent?.budget && parent.kind === 'expense' && !categories.some((c) => c.parentId === parent.id && !c.archived)
  const used = useLiveQuery(() => (draft.id ? db.transactions.where('categoryId').equals(draft.id).count() : 0), [draft.id]) ?? 0

  const save = async () => {
    if (!name.trim()) return setError('Give it a name.')
    const data = { name: name.trim(), icon: icon.trim() || '🏷️', color: draft.color ?? COLORS[draft.id ? 0 : categories.filter((c) => c.kind === kind).length % COLORS.length] }
    if (draft.id) await db.categories.update(draft.id, data)
    else {
      const moved = moveBudget ? { budget: parent!.budget, budgetUntil: parent!.budgetUntil } : {}
      await db.categories.add({ ...data, ...moved, kind, order: nextOrder, ...(parent ? { parentId: parent.id } : {}) })
      if (moveBudget) {
        await db.categories.update(parent!.id, { budget: undefined, budgetUntil: undefined })
        tell(`Budget moved to ${data.name}`, `${parent!.name}'s ${formatMoney(parent!.budget!, currency)} monthly budget is now on ${data.name}. Change it in Budgets.`)
      }
    }
    onClose()
  }

  const remove = async () => {
    if (!draft.id) return
    if (draft.archived || used > 0 || hasSubs) await db.categories.update(draft.id, { archived: !draft.archived })
    else {
      if (!(await ask({ title: `Delete "${draft.name}"?`, text: 'This cannot be undone.', yes: 'Delete' }))) return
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
      {/* Only for a new main category: a subcategory follows its category, and one in use keeps its type. */}
      {!draft.id && !parent && (
        <div>
          <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Add category for</span>
          <Picker title="Add category for" value={kind} onChange={(v) => setKind(v as TxType)} groups={[{ options: [{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }] }]} />
        </div>
      )}
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {draft.id && (
          <button type="button" onClick={remove} className={draft.archived ? btnSecondary : btnDanger}>
            {draft.archived ? 'Unhide' : used > 0 || hasSubs ? 'Hide' : 'Delete'}
          </button>
        )}
        {draft.id && !parent && !draft.archived && (
          <button type="button" onClick={() => onAddSub(draft as Category)} className={btnSecondary}>
            <Plus size={16} /> Add subcategory
          </button>
        )}
        <button type="submit" className={`${btnPrimary} flex-1`}>Save</button>
      </div>
      {draft.id && !draft.archived && used > 0 && <p className="text-xs text-slate-500 dark:text-slate-400">This category has transactions, so it can be hidden but not deleted. Your history stays intact.</p>}
    </form>
  )
}
