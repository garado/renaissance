import type { components } from './api-types'

export type Counter = components['schemas']['Counter']

export const periodText = (p: Counter['period']) => (p === 'year' ? 'this year' : p === 'month' ? 'this month' : '')

const num = (n: number) => String(Math.round(n * 100) / 100)

/** "7 / 12 books this year", "31 km" */
export function progressText(c: Counter): string {
  const count = c.target ? `${num(c.progress)} / ${num(c.target)}` : num(c.progress)
  return [count, c.name, periodText(c.period)].filter(Boolean).join(' ')
}

export const fraction = (c: Counter) => (c.target ? Math.max(0, Math.min(1, c.progress / c.target)) : null)

/** "+1 books", "-2 km" */
export const amountText = (amount: number, name: string) => `${amount > 0 ? '+' : ''}${num(amount)} ${name}`

/** "2026", "nov 2026" */
export function historyLabel(period: string): string {
  if (period.length === 4) return period
  const d = new Date(`${period}-01T00:00:00Z`)
  return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }).toLowerCase()
}
