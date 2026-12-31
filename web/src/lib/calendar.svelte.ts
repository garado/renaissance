import { Choice } from './choice.svelte'
import { addDays, today } from './dates'

export const scheduleView = new Choice('view.schedule', [
  { id: 'timeline', label: 'timeline' },
  { id: 'front', label: 'front' },
  { id: 'calendar', label: 'calendar' },
])

// schedule → calendar → day view on `day`
export function openScheduleDay(day: string): void {
  calendar.day = day
  calendar.focus = `${day.slice(0, 7)}-01`
  calendarZoom.set('day')
  scheduleView.set('calendar')
  location.hash = '#/schedule'
}

export const calendarZoom =new Choice('zoom.calendar', [
  { id: 'day', label: 'day' },
  { id: 'month', label: 'month' },
  { id: 'year', label: 'year' },
], 'month')

export const calendar = $state<{ focus: string; day: string; origin: string | null }>({ focus: `${today().slice(0, 7)}-01`, day: today(), origin: null })

const EPOCH = '2000-01-02' // a sunday

export const weekStart = (i: number) => addDays(EPOCH, i * 7)

export const weekIndex = (day: string) =>
  Math.floor((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${EPOCH}T00:00:00Z`)) / (7 * 86_400_000))

export const monthName = (ym: string, opts: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' }) =>
  new Date(`${ym.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' }).toLowerCase()

// the open calendar view's month/year stepper, for shift+j/k
export const calendarStep: { fn: ((dir: 1 | -1) => void) | null; today: (() => void) | null } = { fn: null, today: null }

export function useCalendarStep(fn: (dir: 1 | -1) => void, today: () => void): void {
  $effect(() => {
    calendarStep.fn = fn
    calendarStep.today = today
    return () => {
      if (calendarStep.fn === fn) calendarStep.fn = null
      if (calendarStep.today === today) calendarStep.today = null
    }
  })
}
