import { compactDate, fuzzyLabel, period } from './fuzzy'

export function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)
}

export function shortDate(date: string, now = today()): string {
  if (period(date)?.precision !== 'day') return fuzzyLabel(date, now)
  const n = daysBetween(now, date)
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  if (n === -1) return 'yesterday'
  const d = new Date(`${date}T00:00:00Z`)
  if (n > 1 && n < 7) return `in ${n}d`
  const sameYear = date.slice(0, 4) === now.slice(0, 4)
  return d.toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric', timeZone: 'UTC',
  }).toLowerCase()
}

export const isPast = (date: string, now = today()) => (period(date)?.end ?? date) < now

export function dueText(date: string, now = today()): string {
  const p = period(date)
  if (p && p.precision !== 'day') {
    const label = compactDate(date, p.year !== Number(now.slice(0, 4)))
    return p.end < now ? `overdue (${label})` : `due ${label}`
  }
  const n = daysBetween(now, date)
  if (n === 0) return 'due today'
  if (n === 1) return 'due tomorrow'
  if (n > 1) return `due in ${n} days`
  return `overdue ${-n} ${n === -1 ? 'day' : 'days'}`
}

export function timeAgo(timestamp: string, now: number = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(timestamp)) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days === 1) return 'yesterday'
  if (days < 14) return `${days} days ago`
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`
  if (days < 730) return `${Math.floor(days / 30)} months ago`
  return `${Math.floor(days / 365)} years ago`
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function localDateOf(timestamp: string): string {
  const d = new Date(timestamp)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function clockTime(timestamp: string): string {
  // 9:20AM
  return new Date(timestamp).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '')
}

export function parseDuration(text: string): number | null | undefined {
  const s = text.trim().toLowerCase().replace(/\s+/g, '')
  if (!s) return null
  let m: RegExpMatchArray | null
  if ((m = s.match(/^(\d+)m?$/))) return positive(Number(m[1]))
  if ((m = s.match(/^(\d+(?:\.\d+)?)h$/))) return positive(Math.round(Number(m[1]) * 60))
  if ((m = s.match(/^(\d+)h(\d+)m?$/))) return positive(Number(m[1]) * 60 + Number(m[2]))
  return undefined
}

function positive(n: number): number | undefined {
  return n > 0 && n <= 1440 ? n : undefined
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return [h ? `${h}h` : '', m ? `${m}m` : ''].filter(Boolean).join(' ')
}
