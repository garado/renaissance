import type { components } from './api-types'
import { api, call } from './api'
import { Live } from './live'
import { errorMessage } from './session.svelte'

type S = components['schemas']
export type Timer = NonNullable<S['Timer']>
export type WorkLog = S['WorkLog']

class TimerState {
  running = $state<Timer | null>(null)
  now = $state(Date.now())
  justStopped = $state<WorkLog | null>(null)
  resumable = $state<WorkLog | null>(null)
  busy = $state(false)
  error = $state<string | null>(null)

  #tick: ReturnType<typeof setInterval> | undefined
  readonly live = new Live(() => this.load(), () => this.busy)

  get elapsed(): string {
    if (!this.running?.log.started_at) return ''
    const s = Math.max(0, Math.floor((this.now - Date.parse(this.running.log.started_at)) / 1000))
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`
  }

  isRunningOnTask(taskId: string): boolean {
    return this.running?.log.task_id === taskId
  }

  get label(): string {
    return this.running?.log.task_title ?? this.running?.campaign_name ?? ''
  }

  async load(): Promise<void> {
    try {
      await this.live.sync()
      const res = await call(api.GET('/timer'))
      this.#set(res.running)
      this.resumable = res.resumable
    } catch (err) {
      this.#fail(err)
    }
  }

  startTask(taskId: string): Promise<void> {
    return this.#start({ task_id: taskId })
  }

  startCampaign(campaignId: string): Promise<void> {
    return this.#start({ campaign_id: campaignId })
  }

  async #start(body: { task_id?: string; campaign_id?: string }): Promise<void> {
    this.busy = true
    try {
      const res = await call(api.POST('/timer/start', { body }))
      this.#set(res.running)
      this.error = null
    } catch (err) {
      this.#fail(err)
    } finally {
      this.busy = false
    }
  }

  async stop(): Promise<void> {
    this.busy = true
    try {
      const { stopped } = await call(api.POST('/timer/stop'))
      this.#set(null)
      this.justStopped = stopped
      this.resumable = stopped
      this.error = null
    } catch (err) {
      this.#fail(err)
    } finally {
      this.busy = false
    }
  }

  async resume(): Promise<void> {
    this.busy = true
    try {
      this.#set((await call(api.POST('/timer/resume'))).running)
      this.error = null
    } catch (err) {
      this.#fail(err)
    } finally {
      this.busy = false
    }
  }

  #set(timer: Timer | null): void {
    this.running = timer
    if (timer) this.resumable = null
    clearInterval(this.#tick)
    if (timer) {
      this.now = Date.now()
      this.#tick = setInterval(() => (this.now = Date.now()), 1000)
    }
  }

  #fail(err: unknown): void {
    const message = errorMessage(err)
    if (message === null) this.live.stop()
    else this.error = message
  }
}

export const timerState = new TimerState()
