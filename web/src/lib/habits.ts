import type { components } from './api-types'
import { api, call } from './api'
import { addDays } from './dates'

export type Habit = components['schemas']['Habit']

/** the last n days, oldest first, ending today */
export function lastDays(today: string, n = 7): string[] {
  return Array.from({ length: n }, (_, i) => addDays(today, i - n + 1))
}

export function mondayOf(day: string): string {
  const dow = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7
  return addDays(day, -dow)
}

export function recentCount(h: Habit, today: string): number {
  const from = addDays(today, -6)
  return h.checks.filter((d) => d >= from && d <= today).length
}

export function recentTarget(h: Habit, today: string): number {
  const from = addDays(today, -6)
  return Math.max(0, h.per_week - h.skips.filter((d) => d >= from && d <= today).length)
}

export function weekTarget(h: Habit, day: string): number {
  const monday = mondayOf(day)
  const sunday = addDays(monday, 6)
  return Math.max(0, h.per_week - h.skips.filter((d) => d >= monday && d <= sunday).length)
}

export type DayState = 'done' | 'skipped' | 'empty'

export const dayState = (h: Habit, day: string): DayState =>
  h.checks.includes(day) ? 'done' : h.skips.includes(day) ? 'skipped' : 'empty'

export const targetLabel = (perWeek: number) => (perWeek === 7 ? 'daily' : `${perWeek}× a week`)

export const weekday = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).toLowerCase()

/** empty → done → skipped → empty */
export async function cycleDay(h: Habit, day: string): Promise<Habit> {
  const params = { params: { path: { id: h.id, day } } }
  const state = dayState(h, day)
  if (state === 'empty') return call(api.PUT('/habits/{id}/checks/{day}', params))
  if (state === 'done') return call(api.PUT('/habits/{id}/skips/{day}', params))
  return call(api.DELETE('/habits/{id}/skips/{day}', params))
}

export async function toggleDay(h: Habit, day: string): Promise<Habit> {
  const params = { params: { path: { id: h.id, day } } }
  return h.checks.includes(day)
    ? call(api.DELETE('/habits/{id}/checks/{day}', params))
    : call(api.PUT('/habits/{id}/checks/{day}', params))
}
