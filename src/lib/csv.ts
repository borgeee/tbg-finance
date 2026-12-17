const DELIMITERS = [',', ';', '\t'] as const

/** Picks the delimiter that splits the first non-empty line into the most fields. */
export function detectDelimiter(text: string) {
  const line = text.split(/\r?\n/).find((l) => l.trim()) ?? ''
  let best: string = ','
  let bestCount = 0
  for (const d of DELIMITERS) {
    const count = line.split(d).length - 1
    if (count > bestCount) (best = d), (bestCount = count)
  }
  return best
}

/** RFC 4180-style parser: quoted fields, escaped quotes, CRLF/LF line endings. Drops blank rows. */
export function parseCsv(text: string, delimiter = detectDelimiter(text)): string[][] {
  const src = text.replace(/^﻿/, '')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') (field += '"'), i++
        else quoted = false
      } else field += ch
    } else if (ch === '"') quoted = true
    else if (ch === delimiter) row.push(field), (field = '')
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += ch
  }
  if (field || row.length) row.push(field), rows.push(row)
  return rows.filter((r) => r.some((c) => c.trim()))
}

/** Text cells starting with = + @ are prefixed so spreadsheets don't run them as formulas. */
const safeText = (s: string) => (/^[=+@\t\r]/.test(s) ? `'${s}` : s)

export function toCsv(rows: (string | number)[][]) {
  return rows
    .map((r) =>
      r
        .map((v) => {
          const s = typeof v === 'number' ? String(v) : safeText(v)
          return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
        })
        .join(','),
    )
    .join('\r\n')
}
