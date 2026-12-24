import { api, call } from './api'

const POLL_MS = 4000

/**
 * Calls `onChange` when another client (the phone, another tab) has changed something.
 * Set `seq` from a snapshot's `last_seq`, or call `sync()` before loading data.
 */
export class Live {
  seq = 0
  readonly #onChange: () => Promise<void>
  readonly #paused: () => boolean
  #timer: ReturnType<typeof setInterval> | undefined
  #polling = false

  constructor(onChange: () => Promise<void>, paused: () => boolean = () => false) {
    this.#onChange = onChange
    this.#paused = paused
  }

  async sync(): Promise<void> {
    this.seq = (await call(api.GET('/events/cursor'))).last_seq
  }

  start(): void {
    this.stop()
    this.#timer = setInterval(() => void this.#poll(), POLL_MS)
  }

  stop(): void {
    clearInterval(this.#timer)
  }

  async #poll(): Promise<void> {
    if (this.#polling || document.hidden || this.#paused()) return
    this.#polling = true
    try {
      const events = await call(api.GET('/events', { params: { query: { after: this.seq, limit: 1 } } }))
      if (events.length > 0) await this.#onChange()
    } catch {
      /* the next poll retries */
    } finally {
      this.#polling = false
    }
  }
}
