import type { components } from './api-types'
import { api, call } from './api'
import { addDays, localDateOf } from './dates'
import { errorMessage } from './session.svelte'

export type CalendarEvent = components['schemas']['CalendarEvent']

export function daysOf(e: CalendarEvent): string[] {
  const first = e.all_day ? e.start : localDateOf(e.start)
  // a timed event ending at midnight doesn't touch the next day
  const last = e.all_day ? e.end : localDateOf(new Date(Math.max(Date.parse(e.start), Date.parse(e.end) - 1)).toISOString())
  const out: string[] = []
  for (let d = first; d <= last && out.length < 62; d = addDays(d, 1)) out.push(d)
  return out
}

class CalendarEvents {
  events = $state<CalendarEvent[]>([])
  configured = $state(true)
  error = $state<string | null>(null)
  #range: [string, string] | null = null
  #seq = 0

  byDay = $derived.by(() => {
    const map = new Map<string, CalendarEvent[]>()
    for (const e of this.events) {
      for (const d of daysOf(e)) {
        const list = map.get(d)
        if (list) list.push(e)
        else map.set(d, [e])
      }
    }
    for (const list of map.values()) list.sort((a, b) => Number(b.all_day) - Number(a.all_day))
    return map
  })

  async load(from: string, to: string): Promise<void> {
    this.#range = [from, to]
    const n = ++this.#seq
    try {
      const res = await call(api.GET('/calendar-events', { params: { query: { from, to } } }))
      if (n !== this.#seq) return
      this.events = res.events
      this.configured = res.configured
      this.error = null
    } catch (err) {
      if (n === this.#seq) this.error = errorMessage(err)
    }
  }

  reload(): void {
    if (this.#range) void this.load(...this.#range)
  }
}

export const calendarEvents = new CalendarEvents()
