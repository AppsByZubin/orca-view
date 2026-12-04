// Number and date formatting for an Indian-market desk: lakh/crore grouping,
// rupee amounts, compact K / L / Cr, and P&L colouring.

const inGroup = (decimals: number) =>
  new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })

const isNum = (n: number | null | undefined): n is number =>
  typeof n === 'number' && Number.isFinite(n)

/** 2345678.5 -> "23,45,678.50" */
export function num(n: number | null | undefined, decimals = 2): string {
  if (!isNum(n)) return '—'
  // Values that round to zero print as "0.00", not "-0.00".
  const v = Math.abs(n) < 0.5 * 10 ** -decimals ? 0 : n
  return inGroup(decimals).format(v)
}

/** Compact Indian units: 1170 -> "1.17K", 245000 -> "2.45L", 23400000 -> "2.34Cr". */
export function compact(n: number): string {
  const a = Math.abs(n)
  const s = n < 0 ? '-' : ''
  if (a >= 1e7) return `${s}${(a / 1e7).toFixed(2)}Cr`
  if (a >= 1e5) return `${s}${(a / 1e5).toFixed(2)}L`
  if (a >= 1e3) return `${s}${(a / 1e3).toFixed(1)}K`
  return `${s}${a.toFixed(0)}`
}

type MoneyOpts = { compact?: boolean; sign?: boolean; decimals?: number; symbol?: boolean }

/** Rupee amount. sign: prefix "+" on positives (for P&L). */
export function inr(n: number | null | undefined, opts: MoneyOpts = {}): string {
  if (!isNum(n)) return '—'
  const { sign = false, decimals = 0, symbol = true } = opts
  const body = opts.compact ? compact(Math.abs(n)) : inGroup(decimals).format(Math.abs(n))
  const prefix = n < 0 ? '-' : sign && n > 0 ? '+' : ''
  return `${prefix}${symbol ? '₹' : ''}${body}`
}

/** Fraction -> percent: 0.1351 -> "13.51%". */
export function pct(n: number | null | undefined, decimals = 1, sign = false): string {
  if (!isNum(n)) return '—'
  const v = n * 100
  return `${sign && v > 0 ? '+' : ''}${v.toFixed(decimals)}%`
}

/** Tailwind text colour for a P&L value. */
export function pnlClass(n: number | null | undefined): string {
  if (!isNum(n) || Math.abs(n) < 0.005) return 'text-muted-foreground'
  return n > 0 ? 'text-profit' : 'text-loss'
}

const dayMonth = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short' })
const dayMonthYear = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})
const timeFmt = new Intl.DateTimeFormat('en-IN', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'Asia/Kolkata',
})
const dateTimeFmt = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'Asia/Kolkata',
})

/** API dates are "YYYY-MM-DD"; parse as a local calendar date, not UTC midnight. */
export function parseDate(d: string): Date {
  const [y, m, day] = d.split('-').map(Number)
  return new Date(y, m - 1, day)
}

/** "2026-12-01" -> "01 Dec" */
export function expiryLabel(d: string, withYear = false): string {
  return (withYear ? dayMonthYear : dayMonth).format(parseDate(d))
}

const istDayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** Today's date in IST as "YYYY-MM-DD", whatever the browser's zone. */
export function todayIST(): string {
  return istDayFmt.format(new Date())
}

/** "2026-12-04" shifted by n calendar days. */
export function addDays(d: string, n: number): string {
  const x = parseDate(d)
  x.setDate(x.getDate() + n)
  const pad = (v: number) => String(v).padStart(2, '0')
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`
}

/** Whole calendar days from a to b, both "YYYY-MM-DD". */
export function daysBetween(a: string, b: string): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86_400_000)
}

const weekdayFmt = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
})

/** "2026-12-04" -> "Fri, 04 Dec" */
export function weekdayDate(d: string): string {
  return weekdayFmt.format(parseDate(d))
}

/** Calendar days from today to an expiry date. */
export function daysTo(d: string): number {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((parseDate(d).getTime() - today.getTime()) / 86_400_000)
}

/** API timestamps without a zone are UTC (the server stores UTC). */
function parseTs(ts: string): Date {
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(ts) ? ts : `${ts}Z`)
}

const timeSecFmt = new Intl.DateTimeFormat('en-IN', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
  timeZone: 'Asia/Kolkata',
})

export function timeIST(ts: string, seconds = false): string {
  return (seconds ? timeSecFmt : timeFmt).format(parseTs(ts))
}

export function dateTimeIST(ts: string | null | undefined): string {
  return ts ? dateTimeFmt.format(parseTs(ts)) : '—'
}

export function tsMillis(ts: string): number {
  return parseTs(ts).getTime()
}

/** "just now", "12 min ago", "3 h ago", "2 d ago" */
export function ago(ts: string | null | undefined): string {
  if (!ts) return '—'
  const min = Math.round((Date.now() - tsMillis(ts)) / 60_000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`
  return `${Math.round(min / 1440)} d ago`
}

/** "short_strangle" -> "Short strangle" */
export function humanize(s: string): string {
  const t = s.replace(/[_-]+/g, ' ').trim()
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** Tag colour for a trade or leg status. */
export function statusTone(status: string): 'profit' | 'warn' | 'muted' | 'loss' | 'primary' {
  switch (status.toUpperCase()) {
    case 'OPEN':
      return 'profit'
    case 'PENDING':
    case 'DRAFT':
      return 'warn'
    case 'REJECTED':
    case 'FAILED':
      return 'loss'
    default:
      return 'muted'
  }
}
