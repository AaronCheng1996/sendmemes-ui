const intFmt = new Intl.NumberFormat('en')
const compactFmt = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })

/** 5,610 — thousands separators, no decimals. */
export function formatInt(n: number | null | undefined): string {
  return n === null || n === undefined || Number.isNaN(n) ? '—' : intFmt.format(Math.round(n))
}

/** 12.9K / 4.2M above 10,000, the full number below it. */
export function formatCompact(n: number): string {
  return Math.abs(n) < 10000 ? intFmt.format(n) : compactFmt.format(n)
}

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB']

/** 7.0 GB — binary steps, one decimal from MB up. */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '—'
  let v = bytes
  let i = 0
  while (v >= 1024 && i < BYTE_UNITS.length - 1) {
    v /= 1024
    i++
  }
  const digits = i < 2 || v >= 100 ? 0 : 1
  return `${v.toFixed(digits)} ${BYTE_UNITS[i]}`
}

/** 8.3% — one decimal under 10%, none above; "<0.1%" rather than a false 0. */
export function formatPercent(p: number): string {
  const pct = p * 100
  if (pct > 0 && pct < 0.1) return '<0.1%'
  return `${pct < 10 ? pct.toFixed(1) : Math.round(pct)}%`
}

/** "1 album" / "3 albums". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${formatInt(n)} ${n === 1 ? one : many}`
}
