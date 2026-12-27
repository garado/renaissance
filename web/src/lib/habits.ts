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

/** days done since monday */
export function weekCount(h: Habit, today: string): number {
  const monday = mondayOf(today)
  return h.checks.filter((d) => d >= monday && d <= today).length
}

export const targetLabel = (perWeek: number) => (perWeek === 7 ? 'daily' : `${perWeek}× a week`)

export const weekday = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).toLowerCase()

export async function toggleDay(h: Habit, day: string): Promise<Habit> {
  const params = { params: { path: { id: h.id, day } } }
  return h.checks.includes(day)
    ? call(api.DELETE('/habits/{id}/checks/{day}', params))
    : call(api.PUT('/habits/{id}/checks/{day}', params))
}
