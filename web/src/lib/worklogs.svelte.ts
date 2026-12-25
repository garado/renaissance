import type { components } from './api-types'
import { api, call, type Campaign, type Front } from './api'
import { addDays } from './dates'
import { Live } from './live'
import { errorMessage } from './session.svelte'

export type WorkLog = components['schemas']['WorkLog']

/** Days loaded at first, and per "load older" step. */
const CHUNK_DAYS = 30

class WorkLogsState {
  logs = $state<WorkLog[]>([])
  fronts = $state<Front[]>([])
  campaigns = $state<Campaign[]>([])
  /** Oldest day loaded. */
  from = $state('')
  today = $state('')
  loaded = $state(false)
  loadingOlder = $state(false)
  error = $state<string | null>(null)

  #loading = false
  readonly live = new Live(() => this.reload(), () => this.#loading || this.loadingOlder)

  campaign(id: string): Campaign | undefined {
    return this.campaigns.find((c) => c.id === id)
  }

  front(id: string | null | undefined): Front | undefined {
    return this.fronts.find((f) => f.id === id)
  }

  async init(): Promise<void> {
    try {
      const health = await call(api.GET('/health'))
      this.today = health.today
      this.from = addDays(health.today, -(CHUNK_DAYS - 1))
      await this.reload()
      this.loaded = true
    } catch (err) {
      this.#fail(err)
    }
  }

  /** Refetches everything loaded so far. */
  async reload(): Promise<void> {
    if (this.#loading || !this.from) return
    this.#loading = true
    try {
      await this.live.sync() // before the data, so no change in between is missed
      const [logs, fronts, campaigns] = await Promise.all([
        call(api.GET('/work-logs', { params: { query: { from: this.from } } })),
        call(api.GET('/fronts')),
        call(api.GET('/campaigns')),
      ])
      this.logs = logs
      this.fronts = fronts
      this.campaigns = campaigns
      this.error = null
    } catch (err) {
      this.#fail(err)
    } finally {
      this.#loading = false
    }
  }

  async loadOlder(): Promise<void> {
    if (this.loadingOlder || !this.from) return
    this.loadingOlder = true
    try {
      const from = addDays(this.from, -CHUNK_DAYS)
      const older = await call(api.GET('/work-logs', { params: { query: { from, to: addDays(this.from, -1) } } }))
      this.logs = [...this.logs, ...older]
      this.from = from
    } catch (err) {
      this.#fail(err)
    } finally {
      this.loadingOlder = false
    }
  }

  #fail(err: unknown): void {
    const message = errorMessage(err)
    if (message === null) this.live.stop()
    else this.error = message
  }
}

export const workLogsState = new WorkLogsState()
