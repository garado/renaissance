import { api, call } from './api'
import { boardState } from './board.svelte'
import { addDays } from './dates'
import { entryDays, entryPeriod, period } from './fuzzy'
import { errorMessage } from './session.svelte'
import { calendarEvents, type CalendarEvent } from './calendar-events.svelte'
import type { DatedItem } from './calendar-items.svelte'

export type CalendarEntry = { key: string; event?: CalendarEvent; item?: DatedItem }

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)

async function moveEvent(e: CalendarEvent, delta: number) {
  // local calendar days, so the clock time survives a daylight-saving change
  const shift = (v: string) => {
    if (e.all_day) return addDays(v, delta)
    const t = new Date(v)
    t.setDate(t.getDate() + delta)
    return t.toISOString()
  }
  try {
    await call(api.PATCH('/calendar-events/{id}', { params: { path: { id: e.id } }, body: { etag: e.etag, start: shift(e.start), end: shift(e.end) } }))
  } catch (err) {
    calendarEvents.error = errorMessage(err)
  }
  calendarEvents.reload()
}

// drag an item onto another day to move it there
export class CalendarDrag {
  dragging = $state<{ entry: CalendarEntry; from: string; days: string[] } | null>(null)
  dropDay = $state<string | null>(null)

  canDrag = (e: CalendarEntry) => (e.event ? !e.event.recurring : true)

  start = (ev: DragEvent, entry: CalendarEntry, from: string, days: string[] = [from]) => {
    if (!this.canDrag(entry)) return ev.preventDefault()
    this.dragging = { entry, from, days }
    ev.dataTransfer?.setData('text/plain', entry.key)
    if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move'
  }

  end = () => {
    this.dragging = null
    this.dropDay = null
  }

  // handlers for an element that accepts drops for `day`
  zone = (day: string) => ({
    ondragover: (e: DragEvent) => {
      if (!this.dragging) return
      e.preventDefault()
      this.dropDay = day
    },
    ondragleave: (e: DragEvent) => {
      if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node) && this.dropDay === day) this.dropDay = null
    },
    ondrop: (e: DragEvent) => {
      e.preventDefault()
      void this.drop(day)
    },
  })

  async drop(day: string) {
    const d = this.dragging
    this.end()
    if (!d || d.from === day) return
    const delta = dayDiff(d.from, day)
    if (d.entry.event) return moveEvent(d.entry.event, delta)
    const item = d.entry.item!
    if (item.campaign) {
      await boardState.updateCampaign(item.campaign, item.due ? { due_on: day } : { scheduled_on: day })
    } else if (item.task && item.subtask !== undefined) {
      const t = item.task
      const at = item.subtask
      await boardState.updateTask(t, { checklist: t.checklist.map((x, i) => (i === at ? { ...x, due_on: day } : x)) })
    } else if (item.task) {
      const t = item.task
      if (item.due) {
        await boardState.updateTask(t, { due_on: day })
      } else {
        // every entry the dragged days came from moves by the same number of days
        const schedule = t.schedule.map((e) => {
          if (!entryDays(e).some((x) => d.days.includes(x))) return e
          const p = entryPeriod(e)!
          if (p.range) return `${addDays(p.start, delta)}..${addDays(p.end, delta)}`
          return period(e)?.precision === 'day' ? addDays(p.start, delta) : day
        })
        await boardState.updateTask(t, { schedule })
      }
    }
  }
}
