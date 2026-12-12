const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31536000],
  ['month', 2592000],
  ['week', 604800],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
  ['second', 1],
]

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

function toDate(input: string | Date): Date {
  return input instanceof Date ? input : new Date(input)
}

/** "3 hours ago" / "in 3 hours" style relative time, past or future. `now` lets
 *  a caller re-render on a shared clock instead of freezing the first value. */
export function formatRelative(input: string | Date, now: number = Date.now()): string {
  const d = toDate(input)
  if (Number.isNaN(d.getTime())) return typeof input === 'string' ? input : ''

  const diffSeconds = (d.getTime() - now) / 1000
  // A timestamp the server stamped a moment ago can sit a few seconds ahead of
  // this machine's clock; that is "just now", not something still to come.
  if (diffSeconds > -45 && diffSeconds < 5) return 'just now'
  if (diffSeconds >= 5 && diffSeconds < 45) return 'in a moment'
  for (const [unit, secondsInUnit] of RELATIVE_UNITS) {
    if (Math.abs(diffSeconds) >= secondsInUnit) {
      return rtf.format(Math.round(diffSeconds / secondsInUnit), unit)
    }
  }
  return rtf.format(0, 'second')
}

const absFmt = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

/** Locale-formatted absolute timestamp, used alongside formatRelative. */
export function formatAbsolute(input: string | Date): string {
  const d = toDate(input)
  return Number.isNaN(d.getTime()) ? String(input) : absFmt.format(d)
}

const whenFmt = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

/** "Sat, Dec 12, 20:00" — compact enough for a list of upcoming runs. */
export function formatWhen(input: string | Date): string {
  const d = toDate(input)
  return Number.isNaN(d.getTime()) ? String(input) : whenFmt.format(d)
}

/** Elapsed time between two instants: "820 ms", "4.2 s", "3m 05s". */
export function formatDuration(fromIso: string, toIso?: string): string {
  if (!toIso) return '—'
  const ms = new Date(toIso).getTime() - new Date(fromIso).getTime()
  if (!Number.isFinite(ms) || ms < 0) return '—'
  if (ms < 1000) return `${ms} ms`
  const seconds = ms / 1000
  if (seconds < 60) return `${seconds.toFixed(1)} s`
  const minutes = Math.floor(seconds / 60)
  return `${minutes}m ${String(Math.round(seconds % 60)).padStart(2, '0')}s`
}

/** The browser's IANA zone, which the Stats page sends so "today" means today here. */
export function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}
