import { markForcePush } from './sync'
import { db, type Account, type Category, type Recurring, type Transaction, type Trip } from './db'
import { toCsv } from './csv'
import { today } from './dates'
import { getCurrency, setCurrency } from './settings'

export interface BackupFile {
  app: 'tbg-finance'
  version: 1
  exportedAt: string
  currency: string
  categories: Category[]
  accounts: Account[]
  transactions: Transaction[]
  recurring: Recurring[]
  /** Missing in backups made before trips. */
  trips?: Trip[]
}

const LAST_KEY = 'tbg.lastBackup'
export const lastBackupAt = () => Number(localStorage.getItem(LAST_KEY)) || 0
export const markBackedUp = () => localStorage.setItem(LAST_KEY, String(Date.now()))

/**
 * 'txt' is the same JSON content with a .txt name: Chrome on Android only shares certain
 * file types (images, audio, video, PDF, plain text) and refuses .json with "Permission denied".
 */
export async function createBackupFile(format: 'json' | 'txt' = 'json') {
  const [categories, accounts, transactions, recurring, trips] = await Promise.all([
    db.categories.toArray(),
    db.accounts.toArray(),
    db.transactions.toArray(),
    db.recurring.toArray(),
    db.trips.toArray(),
  ])
  const data: BackupFile = {
    app: 'tbg-finance',
    version: 1,
    exportedAt: new Date().toISOString(),
    currency: getCurrency(),
    categories,
    accounts,
    transactions,
    recurring,
    trips,
  }
  const name = `tbg-finance-backup-${today()}.${format}`
  return new File([JSON.stringify(data)], name, { type: format === 'txt' ? 'text/plain' : 'application/json' })
}

export async function createCsvFile() {
  const [transactions, categories, accounts] = await Promise.all([db.transactions.orderBy('date').toArray(), db.categories.toArray(), db.accounts.toArray()])
  const cat = new Map(categories.map((c) => [c.id, c.name]))
  const acc = new Map(accounts.map((a) => [a.id, a.name]))
  const rows: (string | number)[][] = [['Date', 'Type', 'Amount', 'Category', 'Account', 'Note']]
  for (const t of transactions)
    rows.push([
      t.date,
      t.type,
      (t.amount / 100).toFixed(2),
      t.type === 'transfer' ? '' : (cat.get(t.categoryId) ?? ''),
      t.type === 'transfer' ? `${acc.get(t.accountId) ?? ''} → ${t.toAccountId !== undefined ? (acc.get(t.toAccountId) ?? '') : ''}` : (acc.get(t.accountId) ?? ''),
      t.note,
    ])
  return new File([toCsv(rows)], `tbg-finance-transactions-${today()}.csv`, { type: 'text/csv' })
}

export const canShareFiles = () => {
  try {
    return !!navigator.canShare?.({ files: [new File(['{}'], 'x.txt', { type: 'text/plain' })] })
  } catch {
    return false
  }
}

function download(file: File) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/**
 * Saves via the share sheet (e.g. to Google Drive) or as a download.
 * If the phone refuses to share the file, it falls back to a download so the backup is never lost.
 */
export async function saveFile(file: File, how: 'share' | 'download'): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (how === 'share' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name })
      return 'shared'
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return 'cancelled'
      console.warn('Share failed, downloading instead', e)
    }
  }
  download(file)
  return 'downloaded'
}

const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const isId = (v: unknown) => Number.isInteger(v) && (v as number) > 0
const isCents = (v: unknown) => Number.isInteger(v) && (v as number) > 0
const isType = (v: unknown) => v === 'expense' || v === 'income'
const isEntryType = (v: unknown) => isType(v) || v === 'transfer'
/** Transfers need a destination account and no category; other entries need a category. */
const linksOk = (e: { type: unknown; categoryId: unknown; toAccountId?: unknown }) =>
  e.type === 'transfer' ? isId(e.toAccountId) : isId(e.categoryId)

/** Parses and checks a backup file. Throws an Error with a readable message if it isn't valid. */
export function parseBackup(text: string): BackupFile {
  let data: BackupFile
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error("This file isn't a TBG Finance backup (it isn't valid JSON).")
  }
  if (data?.app !== 'tbg-finance') throw new Error("This file isn't a TBG Finance backup.")
  if (data.version !== 1) throw new Error('This backup was made by a newer version of the app. Update the app and try again.')
  const lists = [data.categories, data.accounts, data.transactions, data.recurring]
  if (!lists.every(Array.isArray)) throw new Error('This backup is incomplete or damaged.')
  data.trips ??= []
  if (!Array.isArray(data.trips)) throw new Error('This backup is incomplete or damaged.')
  const bad =
    data.trips.some((t) => !isId(t.id) || !t.name || !isCents(t.budget) || !isDate(t.start) || !isDate(t.end) || [t.parts, t.topUps].some((l) => l !== undefined && !Array.isArray(l))) ||
    data.categories.some((c) => !isId(c.id) || !c.name || !isType(c.kind)) ||
    data.accounts.some((a) => !isId(a.id) || !a.name) ||
    data.transactions.some((t) => !isId(t.id) || !isEntryType(t.type) || !isCents(t.amount) || !isDate(t.date) || !linksOk(t) || !isId(t.accountId)) ||
    data.recurring.some((r) => !isId(r.id) || !isEntryType(r.type) || (r.type === 'transfer' && !isId(r.toAccountId)) || !isCents(r.amount) || !isDate(r.startDate) || !isDate(r.nextDate))
  if (bad) throw new Error('This backup is damaged: some records are invalid.')
  if (typeof data.currency !== 'string' || !/^[A-Z]{3}$/.test(data.currency)) data.currency = getCurrency()
  return data
}

/** Replaces everything on this device with the backup, all-or-nothing. */
export async function restoreBackup(data: BackupFile) {
  await db.transaction('rw', [db.categories, db.accounts, db.transactions, db.recurring, db.trips, db.deletions], async () => {
    await Promise.all([db.categories.clear(), db.accounts.clear(), db.transactions.clear(), db.recurring.clear(), db.trips.clear()])
    await db.categories.bulkAdd(data.categories)
    await db.accounts.bulkAdd(data.accounts)
    await db.transactions.bulkAdd(data.transactions)
    await db.recurring.bulkAdd(data.recurring)
    await db.trips.bulkAdd(data.trips ?? [])
    // Restored records are alive again, even if they had been deleted since the backup.
    const restored = [data.categories, data.accounts, data.transactions, data.recurring, data.trips ?? []].flatMap((l) => l.map((r) => r.uid).filter((u): u is string => !!u))
    await db.deletions.bulkDelete(restored)
  })
  setCurrency(data.currency)
  // With sync on, Drive and the other devices are made to match the restored data.
  markForcePush()
}
