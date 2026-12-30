import type { Campaign, Front, Task } from './api'
import { entryDays, period } from './fuzzy'
import { store } from './store.svelte'

export type DatedItem = {
  key: string
  title: string
  sub: string
  color: string
  due: boolean
  done: boolean
  sensitive?: boolean
  task?: Task
  // index into the task's checklist, for a dated subtask
  subtask?: number
  campaign?: Campaign
}

// day and week dates only; scheduled lands on the first day, due on the last
function dayOf(value: string | null, due: boolean): string | null {
  const p = value ? period(value) : null
  if (!p || (p.precision !== 'day' && p.precision !== 'week')) return null
  return due ? p.end : p.start
}

class CalendarItems {
  get fronts(): Front[] {
    return store.fronts
  }
  get campaigns(): Campaign[] {
    return store.campaigns
  }
  get tasks(): Task[] {
    return store.tasks
  }
  get loaded(): boolean {
    return store.loaded
  }
  get error(): string | null {
    return store.error
  }

  byDay = $derived.by(() => {
    const map = new Map<string, DatedItem[]>()
    const front = (id: string | null | undefined) => this.fronts.find((f) => f.id === id)
    const campaign = (id: string | null | undefined) => this.campaigns.find((c) => c.id === id)
    const put = (day: string | null, item: DatedItem) => {
      if (!day) return
      const list = map.get(day)
      if (list) list.push(item)
      else map.set(day, [item])
    }
    for (const c of this.campaigns) {
      if (c.status === 'dropped') continue
      const base = { title: c.name, sub: front(c.front_id)?.name ?? '', color: front(c.front_id)?.color ?? 'var(--border-strong)', done: c.status === 'done', campaign: c }
      // on a day that's both scheduled and due, only the due shows
      const dueDay = dayOf(c.due_on, true)
      const scheduledDay = dayOf(c.scheduled_on, false)
      if (scheduledDay !== dueDay) put(scheduledDay, { ...base, key: `cs:${c.id}`, due: false })
      put(dueDay, { ...base, key: `cd:${c.id}`, due: true })
    }
    for (const t of this.tasks) {
      if (t.status === 'dropped') continue
      const c = campaign(t.campaign_id)
      const base = { title: t.title, sub: c?.name ?? 'inbox', color: front(c?.front_id)?.color ?? 'var(--border-strong)', done: t.status === 'done', sensitive: t.sensitive, task: t }
      const dueDay = dayOf(t.due_on, true)
      for (const e of t.schedule) for (const d of entryDays(e)) if (d !== dueDay) put(d, { ...base, key: `ts:${t.id}:${d}`, due: false })
      put(dueDay, { ...base, key: `td:${t.id}`, due: true })
      t.checklist.forEach((item, i) => {
        if (!item.due_on) return
        put(dayOf(item.due_on, true), {
          ...base, key: `tc:${t.id}:${i}`, title: item.text, sub: t.sensitive ? base.sub : t.title, due: true,
          done: item.done || base.done, sensitive: item.sensitive || t.sensitive, subtask: i,
        })
      })
    }
    return map
  })

  async load(): Promise<void> {
    await (store.loaded ? store.sync() : store.load())
  }

  reload(): void {
    void store.sync()
  }
}

export const calendarItems = new CalendarItems()
