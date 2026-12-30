import type { components } from './api-types'
import { api, call, type Front } from './api'
import { addDays, clockTime, formatDuration } from './dates'
import { Live } from './live'
import { errorMessage } from './session.svelte'
import { Toggle } from './toggle.svelte'

type S = components['schemas']
export type Item = S['ScheduleItem']
export type EventItem = S['ScheduleEvent']

const CHUNK_DAYS = 30

export interface Entry {
  key: string
  icon: 'work' | 'done' | 'campaign-done' | 'scheduled' | 'due'
  title: string
  sub: string
  frontId: string | null
  faded: boolean
  minutes?: number | null
  sensitive?: boolean
  refId?: string
}

export function pastEntries(items: Item[], dayOf: (timestamp: string) => string, opts: { notes?: boolean } = {}): Map<string, Entry[]> {
  const out = new Map<string, Entry[]>()
  const push = (day: string, e: Entry) => out.set(day, [...(out.get(day) ?? []), e])
  const lastStatus = new Map<string, { day: string; item: EventItem; status: string }>()

  for (const item of items) {
    if (item.kind === 'work_log') {
      const w = item.work_log
      const running = w.started_at !== null && w.ended_at === null
      if (!opts.notes && !running && w.minutes === null) continue
      const sub = running
        ? 'running'
        : [w.minutes ? formatDuration(w.minutes) : '', w.note ?? ''].filter(Boolean).join(' · ') || 'worked on'
      const title = w.task_title ?? item.campaign_name ?? 'journal'
      const line = w.task_title ? [item.campaign_name ?? '', sub].filter(Boolean).join(' · ') : sub
      push(item.on, { key: `w:${w.id}`, icon: 'work', title, sub: line, frontId: item.front_id, faded: false, minutes: w.minutes, sensitive: w.sensitive })
    } else if (item.kind === 'event' && item.event.action === 'status_changed') {
      const e = item.event
      if (e.entity_type !== 'task' && e.entity_type !== 'campaign') continue
      const status = (e.data as { status?: [string, string] }).status?.[1] ?? ''
      const day = dayOf(e.at)
      lastStatus.set(`${day}:${e.entity_id}`, { day, item, status })
    }
  }

  for (const { day, item, status } of lastStatus.values()) {
    if (status !== 'done') continue
    const e = item.event
    const isCampaign = e.entity_type === 'campaign'
    push(day, {
      key: `e:${e.id}`,
      icon: isCampaign ? 'campaign-done' : 'done',
      title: item.entity_name,
      sub: `${clockTime(e.at)} · ${isCampaign ? 'campaign completed' : 'finished'}`,
      frontId: e.front_id,
      faded: true,
    })
  }
  for (const list of out.values()) list.sort((a, b) => Number(a.faded) - Number(b.faded))
  return out
}

export function futureEntries(items: Item[], today: string): Map<string, Entry[]> {
  const out = new Map<string, Entry[]>()
  const push = (day: string, e: Entry) => out.set(day, [...(out.get(day) ?? []), e])
  for (const item of items) {
    if (item.kind === 'scheduled_task' && item.on >= today) {
      push(item.on, { key: `t:${item.task.id}`, refId: item.task.id, icon: 'scheduled', title: item.task.title, sub: 'scheduled', frontId: item.front_id, faded: false, sensitive: item.task.sensitive })
    } else if (item.kind === 'campaign_due' && item.on >= today) {
      push(item.on, { key: `d:${item.campaign.id}`, refId: item.campaign.id, icon: 'due', title: item.campaign.name, sub: 'campaign due', frontId: item.campaign.front_id, faded: false })
    }
  }
  return out
}

class ScheduleState {
  readonly showNotes = new Toggle('show.schedule.notes', 'notes')
  items = $state<Item[]>([])
  fronts = $state<Front[]>([])
  from = $state('')
  to = $state('')
  today = $state('')
  now = $state('')
  loaded = $state(false)
  error = $state<string | null>(null)
  loadingPast = $state(false)
  loadingFuture = $state(false)

  #reloading = false
  readonly live = new Live(() => this.reload(), () => this.#reloading || this.loadingPast || this.loadingFuture)

  front(id: string | null | undefined): Front | undefined {
    return this.fronts.find((f) => f.id === id)
  }

  async init(): Promise<void> {
    try {
      const [health, fronts] = await Promise.all([call(api.GET('/health')), call(api.GET('/fronts'))])
      this.fronts = fronts
      this.today = health.today
      this.from = addDays(health.today, -CHUNK_DAYS)
      this.to = addDays(health.today, CHUNK_DAYS)
      await this.reload()
      this.loaded = true
    } catch (err) {
      this.#fail(err)
    }
  }

  async reload(): Promise<void> {
    if (this.#reloading) return
    this.#reloading = true
    try {
      const [s, fronts] = await Promise.all([this.#fetch(this.from, this.to), call(api.GET('/fronts'))])
      this.items = s.items
      this.fronts = fronts
      this.today = s.today
      this.now = s.now
      this.live.seq = s.last_seq
      this.error = null
    } catch (err) {
      this.#fail(err)
    } finally {
      this.#reloading = false
    }
  }

  async loadPast(): Promise<void> {
    if (this.loadingPast || !this.from) return
    this.loadingPast = true
    try {
      const from = addDays(this.from, -CHUNK_DAYS)
      const s = await this.#fetch(from, addDays(this.from, -1))
      this.items = [...s.items, ...this.items]
      this.from = from
    } catch (err) {
      this.#fail(err)
    } finally {
      this.loadingPast = false
    }
  }

  async loadFuture(): Promise<void> {
    if (this.loadingFuture || !this.to) return
    this.loadingFuture = true
    try {
      const to = addDays(this.to, CHUNK_DAYS)
      const s = await this.#fetch(addDays(this.to, 1), to)
      this.items = [...this.items, ...s.items]
      this.to = to
    } catch (err) {
      this.#fail(err)
    } finally {
      this.loadingFuture = false
    }
  }

  #fetch(from: string, to: string) {
    return call(api.GET('/schedule', { params: { query: { from, to } } }))
  }

  #fail(err: unknown): void {
    const message = errorMessage(err)
    if (message === null) this.live.stop()
    else this.error = message
  }
}

export const scheduleState = new ScheduleState()
