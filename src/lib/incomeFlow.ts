import type { Account, Transaction } from './db'

export interface IncomeFlow {
  /** Income categories whose money landed in the same account(s), biggest first. */
  sources: { categoryId: number; amount: number }[]
  income: number
  /** Where it was transferred, by bank, with the funds inside it. Biggest first. */
  moved: { account?: Account; amount: number; funds: { account: Account; amount: number }[] }[]
  /** Expenses paid straight from where the income landed. */
  spent: number
  /** What hasn't been moved or spent. Below zero when more went out than came in. */
  left: number
}

/**
 * Follows a month's income from the account it landed in. Transfers don't say which income they came from, so
 * income categories that share an account are reported together rather than split by a guess.
 */
export function incomeFlows(txs: Transaction[], accounts: Account[]): IncomeFlow[] {
  const accMap = new Map(accounts.map((a) => [a.id, a]))
  let groups: { accounts: Set<number>; sources: Map<number, number> }[] = []
  for (const t of txs) {
    if (t.type !== 'income') continue
    const hits = groups.filter((g) => g.accounts.has(t.accountId) || g.sources.has(t.categoryId))
    const merged = { accounts: new Set([t.accountId]), sources: new Map([[t.categoryId, t.amount]]) }
    for (const g of hits) {
      for (const a of g.accounts) merged.accounts.add(a)
      for (const [c, n] of g.sources) merged.sources.set(c, (merged.sources.get(c) ?? 0) + n)
    }
    groups = [...groups.filter((g) => !hits.includes(g)), merged]
  }

  return groups
    .map((g) => {
      const sources = [...g.sources].map(([categoryId, amount]) => ({ categoryId, amount })).sort((a, b) => b.amount - a.amount)
      const income = sources.reduce((s, x) => s + x.amount, 0)
      const banks = new Map<number, { amount: number; funds: Map<number, number> }>()
      let spent = 0
      let out = 0
      for (const t of txs) {
        // A card purchase counts where its money was set aside from.
        if (!g.accounts.has(t.type === 'expense' ? (t.asideFrom ?? t.accountId) : t.accountId)) continue
        if (t.type === 'expense') spent += t.amount
        if (t.type !== 'transfer' || t.toAccountId === undefined || g.accounts.has(t.toAccountId)) continue
        out += t.amount
        const bankId = accMap.get(t.toAccountId)?.parentId ?? t.toAccountId
        const b = banks.get(bankId) ?? { amount: 0, funds: new Map<number, number>() }
        b.amount += t.amount
        if (bankId !== t.toAccountId) b.funds.set(t.toAccountId, (b.funds.get(t.toAccountId) ?? 0) + t.amount)
        banks.set(bankId, b)
      }
      const moved = [...banks]
        .map(([id, b]) => ({
          account: accMap.get(id),
          amount: b.amount,
          funds: [...b.funds].map(([fid, amount]) => ({ account: accMap.get(fid)!, amount })).sort((x, y) => y.amount - x.amount),
        }))
        .sort((a, b) => b.amount - a.amount)
      return { sources, income, moved, spent, left: income - out - spent }
    })
    .sort((a, b) => b.income - a.income)
}
