import Dexie, { type EntityTable } from 'dexie'

export type TxType = 'expense' | 'income'

export interface Category {
  id: number
  name: string
  kind: TxType
  icon: string
  color: string
  /** Monthly budget in cents (expense categories only). */
  budget?: number
  archived?: boolean
  order: number
}

export interface Account {
  id: number
  name: string
  icon: string
  archived?: boolean
}

export interface Transaction {
  id: number
  type: TxType
  /** Always positive, in cents. */
  amount: number
  categoryId: number
  accountId: number
  /** Local date, YYYY-MM-DD. */
  date: string
  note: string
  createdAt: number
}

export const db = new Dexie('tbg-finance') as Dexie & {
  categories: EntityTable<Category, 'id'>
  accounts: EntityTable<Account, 'id'>
  transactions: EntityTable<Transaction, 'id'>
}

db.version(1).stores({
  categories: '++id, kind, order',
  accounts: '++id',
  transactions: '++id, date, categoryId, accountId, type',
})

const EXPENSE: [string, string, string][] = [
  ['Groceries', '🛒', '#10b981'],
  ['Eating out', '🍽️', '#f97316'],
  ['Housing', '🏠', '#6366f1'],
  ['Bills & utilities', '💡', '#eab308'],
  ['Transport', '🚌', '#0ea5e9'],
  ['Shopping', '🛍️', '#ec4899'],
  ['Health', '🩺', '#ef4444'],
  ['Entertainment', '🎬', '#8b5cf6'],
  ['Education', '📚', '#14b8a6'],
  ['Gifts', '🎁', '#f43f5e'],
  ['Travel', '✈️', '#06b6d4'],
  ['Other', '📦', '#64748b'],
]
const INCOME: [string, string, string][] = [
  ['Salary', '💼', '#059669'],
  ['Freelance', '🧾', '#0d9488'],
  ['Gifts received', '🎉', '#d946ef'],
  ['Other income', '📈', '#22c55e'],
]

db.on('populate', async (tx) => {
  let order = 0
  await tx.table('categories').bulkAdd([
    ...EXPENSE.map(([name, icon, color]) => ({ name, icon, color, kind: 'expense', order: order++ })),
    ...INCOME.map(([name, icon, color]) => ({ name, icon, color, kind: 'income', order: order++ })),
  ])
  await tx.table('accounts').bulkAdd([
    { name: 'Cash', icon: '💵' },
    { name: 'Bank', icon: '🏦' },
    { name: 'Card', icon: '💳' },
  ])
})
