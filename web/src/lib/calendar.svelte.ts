import { Choice } from './choice.svelte'
import { addDays, today } from './dates'

export const calendarZoom = new Choice('zoom.calendar', [
  { id: 'month', label: 'month' },
  { id: 'year', label: 'year' },
])

// first day of the month in focus, shared so zooming keeps your place;
// origin is where a click in the year view asked to zoom into (css transform-origin)
export const calendar = $state<{ focus: string; origin: string | null }>({ focus: `${today().slice(0, 7)}-01`, origin: null })

const EPOCH = '2000-01-03' // a monday

export const weekStart = (i: number) => addDays(EPOCH, i * 7)

export const weekIndex = (day: string) =>
  Math.floor((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${EPOCH}T00:00:00Z`)) / (7 * 86_400_000))

export const monthName = (ym: string, opts: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' }) =>
  new Date(`${ym.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' }).toLowerCase()
