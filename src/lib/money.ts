const formatters = new Map<string, Intl.NumberFormat>()

export function formatMoney(cents: number, currency: string, signDisplay: 'auto' | 'always' | 'exceptZero' = 'auto') {
  const key = `${currency}|${signDisplay}`
  let f = formatters.get(key)
  if (!f) {
    f = new Intl.NumberFormat(undefined, { style: 'currency', currency, signDisplay })
    formatters.set(key, f)
  }
  return f.format(cents / 100)
}

export function currencySymbol(currency: string) {
  return (
    new Intl.NumberFormat(undefined, { style: 'currency', currency })
      .formatToParts(0)
      .find((p) => p.type === 'currency')?.value ?? currency
  )
}

/** Parses user input like "12.50", "12,50" or "1,234.50" into cents. Returns null if invalid. */
export function parseAmount(input: string): number | null {
  let s = input.trim().replace(/\s/g, '')
  if (!s) return null
  if (s.includes(',') && s.includes('.')) s = s.replace(/,/g, '')
  else s = s.replace(',', '.')
  if (!/^\d*\.?\d*$/.test(s) || s === '.') return null
  const n = Number(s)
  return Number.isFinite(n) ? Math.round(n * 100) : null
}

export const centsToInput = (cents: number) => String(cents / 100)
