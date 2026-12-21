import { db, type Frequency, type Recurring } from './db'
import { parseISODate, toISODate, today } from './dates'

export const FREQUENCY_LABEL: Record<Frequency, string> = { weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' }

/** The occurrence after `iso`. Monthly/yearly keep the start date's day, clamped to short months. */
export function nextOccurrence(iso: string, frequency: Frequency, anchorDay: number) {
  const d = parseISODate(iso)
  if (frequency === 'weekly') {
    d.setDate(d.getDate() + 7)
    return toISODate(d)
  }
  const month = d.getMonth() + (frequency === 'monthly' ? 1 : 12)
  const lastDay = new Date(d.getFullYear(), month + 1, 0).getDate()
  return toISODate(new Date(d.getFullYear(), month, Math.min(anchorDay, lastDay)))
}

const anchorOf = (r: Pick<Recurring, 'startDate'>) => parseISODate(r.startDate).getDate()

/** First occurrence on or after `from` (used when resuming a paused rule, so missed ones aren't backfilled). */
export function firstOnOrAfter(r: Pick<Recurring, 'startDate' | 'frequency'>, from: string) {
  let next = r.startDate
  for (let i = 0; next < from && i < 5000; i++) next = nextOccurrence(next, r.frequency, anchorOf(r))
  return next
}

/**
 * Creates any transactions that have come due for active rules.
 * Runs in one read-write transaction, so overlapping calls can't create duplicates.
 */
export function runRecurring() {
  const now = today()
  return db.transaction('rw', db.recurring, db.transactions, db.deletions, async () => {
    const due = await db.recurring.where('nextDate').belowOrEqual(now).toArray()
    let created = 0
    for (const r of due) {
      if (!r.active) continue
      let next = r.nextDate
      for (let i = 0; next <= now && i < 500; i++) {
        // Same uid on every device, so if another device already created (and synced) this one, skip it.
        const uid = r.uid ? `rec-${r.uid}-${next}` : undefined
        if (uid && ((await db.transactions.where('uid').equals(uid).count()) || (await db.deletions.get(uid)))) {
          next = nextOccurrence(next, r.frequency, anchorOf(r))
          continue
        }
        await db.transactions.add({
          uid,
          type: r.type,
          amount: r.amount,
          categoryId: r.categoryId,
          accountId: r.accountId,
          note: r.note,
          date: next,
          createdAt: Date.now(),
          recurringId: r.id,
          ...(r.toAccountId !== undefined ? { toAccountId: r.toAccountId } : {}),
          ...(r.asideFrom !== undefined && r.asideTo !== undefined ? { asideFrom: r.asideFrom, asideTo: r.asideTo } : {}),
        })
        created++
        next = nextOccurrence(next, r.frequency, anchorOf(r))
      }
      await db.recurring.update(r.id, { nextDate: next })
    }
    return created
  })
}
