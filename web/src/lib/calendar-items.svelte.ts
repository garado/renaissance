import { api, call, type Campaign, type Front, type Task } from './api'
import { period } from './fuzzy'
import { errorMessage } from './session.svelte'

export type DatedItem = {
  key: string
  title: string
  sub: string
  color: string
  due: boolean
  done: boolean
  sensitive?: boolean
  task?: Task
  campaign?: Campaign
}

// day and week dates only; scheduled lands on the first day, due on the last
function dayOf(value: string | null, due: boolean): string | null {
  const p = value ? period(value) : null
  if (!p || (p.precision !== 'day' && p.precision !== 'week')) return null
  return due ? p.end : p.start
}

class CalendarItems {
  fronts = $state<Front[]>([])
  campaigns = $state<Campaign[]>([])
  tasks = $state<Task[]>([])
  loaded = $state(false)
  error = $state<string | null>(null)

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
      put(dayOf(c.scheduled_on, false), { ...base, key: `cs:${c.id}`, due: false })
      put(dayOf(c.due_on, true), { ...base, key: `cd:${c.id}`, due: true })
    }
    for (const t of this.tasks) {
      if (t.status === 'dropped') continue
      const c = campaign(t.campaign_id)
      const base = { title: t.title, sub: c?.name ?? 'inbox', color: front(c?.front_id)?.color ?? 'var(--border-strong)', done: t.status === 'done', sensitive: t.sensitive, task: t }
      put(dayOf(t.scheduled_on, false), { ...base, key: `ts:${t.id}`, due: false })
      put(dayOf(t.due_on, true), { ...base, key: `td:${t.id}`, due: true })
    }
    return map
  })

  async load(): Promise<void> {
    try {
      ;[this.fronts, this.campaigns, this.tasks] = await Promise.all([
        call(api.GET('/fronts')),
        call(api.GET('/campaigns')),
        call(api.GET('/tasks')),
      ])
      this.loaded = true
      this.error = null
    } catch (err) {
      this.error = errorMessage(err)
    }
  }

  reload(): void {
    if (this.loaded) void this.load()
  }
}

export const calendarItems = new CalendarItems()
