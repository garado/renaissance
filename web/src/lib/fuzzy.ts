// fuzzy dates: 2027, 2027-Q2, 2027-04, 2027-W04 (ISO week), 2027-04-15

export type Precision = 'year' | 'quarter' | 'month' | 'week' | 'day'

export interface Period {
  precision: Precision
  start: string
  end: string
  year: number
}

const RE = /^(\d{4})(?:-(?:Q([1-4])|W(\d{2})|(\d{2})(?:-(\d{2}))?))?$/
const DAY = 86_400_000
const RANK: Record<Precision, number> = { day: 0, week: 1, month: 2, quarter: 3, year: 4 }
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const pad = (n: number) => String(n).padStart(2, '0')

function isoWeekMonday(y: number, week: number): number {
  const jan4 = Date.UTC(y, 0, 4)
  return jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * DAY + (week - 1) * 7 * DAY
}

export function period(value: string): Period | null {
  const m = RE.exec(value)
  if (!m) return null
  const year = Number(m[1])
  const [, , q, w, mo, d] = m
  if (q) {
    const first = (Number(q) - 1) * 3
    return { precision: 'quarter', start: iso(Date.UTC(year, first, 1)), end: iso(Date.UTC(year, first + 3, 0)), year }
  }
  if (w) {
    const week = Number(w)
    const monday = isoWeekMonday(year, week)
    if (week < 1 || new Date(monday + 3 * DAY).getUTCFullYear() !== year) return null
    return { precision: 'week', start: iso(monday), end: iso(monday + 6 * DAY), year }
  }
  if (mo) {
    const month = Number(mo)
    if (month < 1 || month > 12) return null
    if (d) {
      if (iso(Date.UTC(year, month - 1, Number(d))) !== value) return null
      return { precision: 'day', start: value, end: value, year }
    }
    return { precision: 'month', start: iso(Date.UTC(year, month - 1, 1)), end: iso(Date.UTC(year, month, 0)), year }
  }
  return { precision: 'year', start: `${year}-01-01`, end: `${year}-12-31`, year }
}

/** ISO week number and its year for a YYYY-MM-DD day. */
export function isoWeekOf(day: string): { year: number; week: number } {
  const ms = Date.parse(`${day}T00:00:00Z`)
  const thursday = ms + (3 - ((new Date(ms).getUTCDay() + 6) % 7)) * DAY
  const year = new Date(thursday).getUTCFullYear()
  return { year, week: Math.floor((thursday - Date.UTC(year, 0, 1)) / (7 * DAY)) + 1 }
}

/** For sorting: by start, more precise first. */
export const sortKey = (value: string) => {
  const p = period(value)
  return p ? `${p.start}|${RANK[p.precision]}` : value
}

/** "2027", "Q2 2027", "april", "april 2027", "week 4", "week 4, 2027". Days are left to shortDate. */
export function fuzzyLabel(value: string, today: string): string {
  const p = period(value)
  if (!p) return value
  const thisYear = p.year === Number(today.slice(0, 4))
  switch (p.precision) {
    case 'year': return String(p.year)
    case 'quarter': return `Q${value.slice(6)} ${p.year}`
    case 'month': return `${MONTHS[Number(value.slice(5, 7)) - 1]}${thisYear ? '' : ` ${p.year}`}`
    case 'week': return `week ${Number(value.slice(6))}${thisYear ? '' : `, ${p.year}`}`
    default: return value
  }
}

/**
 * Reads what you typed: 2027, q2 2027, april 2027, apr, week 4 2027, w4,
 * 15 apr 2027, today, tomorrow, or a stored form like 2027-04-15.
 * Returns the stored form, null for empty, undefined if not understood.
 */
export function parseFuzzy(text: string, today: string): string | null | undefined {
  const t = text.trim().toLowerCase().replace(/,/g, ' ').replace(/\s+/g, ' ')
  if (!t) return null
  if (t === 'today') return today
  if (t === 'tomorrow') return iso(Date.parse(`${today}T00:00:00Z`) + DAY)
  const upper = t.toUpperCase()
  if (RE.test(upper)) return period(upper) ? upper : undefined

  const currentYear = Number(today.slice(0, 4))
  const words = t.split(' ')
  const yearWord = words.find((x) => /^\d{4}$/.test(x))
  const year = yearWord ? Number(yearWord) : currentYear
  const rest = words.filter((x) => x !== yearWord)
  const monthOf = (x: string) => (x.length >= 3 ? MONTHS.findIndex((m) => m.startsWith(x)) : -1)
  const ok = (v: string) => (period(v) ? v : undefined)
  // no year typed: the next one coming up
  const ahead = (make: (y: number) => string) => {
    const v = ok(make(year))
    if (yearWord || !v || period(v)!.end >= today) return v
    return ok(make(year + 1))
  }

  if (rest.length === 1 && /^q[1-4]$/.test(rest[0])) return ahead((y) => `${y}-Q${rest[0][1]}`)
  const week = rest.join(' ').match(/^(?:week|wk|w) ?(\d{1,2})$/)
  if (week) return ahead((y) => `${y}-W${pad(Number(week[1]))}`)
  if (rest.length === 1 && monthOf(rest[0]) >= 0) return ahead((y) => `${y}-${pad(monthOf(rest[0]) + 1)}`)
  if (rest.length === 2) {
    const [a, b] = rest
    const [dayWord, monthWord] = /^\d{1,2}$/.test(a) ? [a, b] : [b, a]
    const m = monthOf(monthWord)
    if (/^\d{1,2}$/.test(dayWord) && m >= 0) return ahead((y) => `${y}-${pad(m + 1)}-${pad(Number(dayWord))}`)
  }
  return undefined
}

const SHORT = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** "15 jan", "w4", "jan", "Q2", "2030"; with the year when asked. */
export function compactDate(value: string, withYear = false): string {
  const p = period(value)
  if (!p) return value
  const y = withYear ? ` ${p.year}` : ''
  switch (p.precision) {
    case 'year': return String(p.year)
    case 'quarter': return `Q${value.slice(6)}${y}`
    case 'month': return `${SHORT[Number(value.slice(5, 7)) - 1]}${y}`
    case 'week': return `w${Number(value.slice(6))}${y}`
    default: return `${Number(value.slice(8))} ${SHORT[Number(value.slice(5, 7)) - 1]}${y}`
  }
}


// schedule entries: a fuzzy date, or a range of days written "2027-03-03..2027-03-07"
const RANGE = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/

export function entryPeriod(value: string): { start: string; end: string; range: boolean } | null {
  const r = RANGE.exec(value)
  if (!r) {
    const p = period(value)
    return p && { start: p.start, end: p.end, range: false }
  }
  if (!period(r[1]) || !period(r[2]) || r[2] < r[1]) return null
  return { start: r[1], end: r[2], range: true }
}

/** the days an entry puts a task on: a day, a week's first day, or every day of a range */
export function entryDays(value: string): string[] {
  const p = entryPeriod(value)
  if (!p) return []
  if (p.range) {
    const out: string[] = []
    for (let d = p.start; d <= p.end && out.length < 62; d = iso(Date.parse(`${d}T00:00:00Z`) + DAY)) out.push(d)
    return out
  }
  const precision = period(value)!.precision
  return precision === 'day' || precision === 'week' ? [p.start] : []
}

export function entryLabel(value: string): string {
  const r = RANGE.exec(value)
  return r ? `${compactDate(r[1])} – ${compactDate(r[2])}` : compactDate(value)
}

/** a typed entry: anything parseFuzzy takes, or two days joined by "-", "to" or ".." */
export function parseEntry(text: string, today: string): string | null | undefined {
  const parts = text.split(/\s+-\s+|\s+to\s+|\.\./)
  if (parts.length !== 2) return parseFuzzy(text, today)
  let [a, b] = parts.map((p) => parseFuzzy(p, today))
  // a past start with no year typed rolls to next year; pull it back if that put it after the end
  if (a && b && a > b && !/\d{4}/.test(parts[0])) {
    const back = `${Number(a.slice(0, 4)) - 1}${a.slice(4)}`
    if (period(back) && back <= b) a = back
  }
  if (!a || !b || period(a)?.precision !== 'day' || period(b)?.precision !== 'day' || b < a) return undefined
  return a === b ? a : `${a}..${b}`
}
