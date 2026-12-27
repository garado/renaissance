import type { components } from './api-types'
import { formatDuration } from './dates'

export type Counter = components['schemas']['Counter']

export function periodText(c: Pick<Counter, 'period' | 'window_days'>): string {
  switch (c.period) {
    case 'week': return 'this week'
    case 'month': return 'this month'
    case 'year': return 'this year'
    case 'rolling': return `last ${c.window_days} days`
    default: return ''
  }
}

const num = (n: number) => String(Math.round(n * 100) / 100)

/** a counter's value in its own terms: 7, or 1h 20m for time */
export const valueText = (c: Pick<Counter, 'measure'>, n: number) =>
  c.measure === 'time' ? (n > 0 ? formatDuration(Math.round(n)) : '0m') : num(n)

/** "7 / 12 books this year", "1h 20m / 2h guitar last 14 days" */
export function progressText(c: Counter): string {
  const count = c.target ? `${valueText(c, c.progress)} / ${valueText(c, c.target)}` : valueText(c, c.progress)
  return [count, c.name, periodText(c)].filter(Boolean).join(' ')
}

export const fraction = (c: Counter) => (c.target ? Math.max(0, Math.min(1, c.progress / c.target)) : null)

/** "+1 books", "-2 km" */
export const amountText = (amount: number, name: string) => `${amount > 0 ? '+' : ''}${num(amount)} ${name}`

/** "2026", "nov 2026", "week 51 2026" */
export function historyLabel(period: string): string {
  if (period.length === 4) return period
  const week = /^(\d{4})-W(\d{2})$/.exec(period)
  if (week) return `week ${Number(week[2])} ${week[1]}`
  const d = new Date(`${period}-01T00:00:00Z`)
  return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }).toLowerCase()
}
