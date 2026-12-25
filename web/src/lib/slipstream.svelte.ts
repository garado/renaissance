import type { components } from './api-types'
import { api, call, type Front } from './api'
import { addDays } from './dates'
import { Live } from './live'
import { errorMessage } from './session.svelte'

type S = components['schemas']
export type SlipItem = S['SlipstreamItem']
export type SlipEvent = S['SlipstreamEvent']

/** Days loaded on open, on each side of today, and per scroll step. */
const CHUNK_DAYS = 30

/**
 * Which past events show on the timeline. Everything else (renames, reorders,
 * small edits) is left out. Change this to change what counts as "activity".
 */
export function isActivity(e: SlipEvent): boolean {
  const { entity_type, action } = e.event
  if (entity_type === 'front') return false
  return action === 'created' || action === 'status_changed'
}

class SlipstreamState {
  items = $state<SlipItem[]>([])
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

  /** First load: 30 days either side of today. */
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

  /** Refetches the whole loaded range (after a change elsewhere). */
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

  /** Loads 30 more days before the current start. */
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

  /** Loads 30 more days after the current end. */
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
    return call(api.GET('/slipstream', { params: { query: { from, to } } }))
  }

  #fail(err: unknown): void {
    const message = errorMessage(err)
    if (message === null) this.live.stop()
    else this.error = message
  }
}

export const slipstreamState = new SlipstreamState()
