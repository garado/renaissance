import { errorMessage } from './session.svelte'

/**
 * Saves an edit window on its own: shortly after the last change, and right
 * away on flush() (Enter, or closing the window). Saves never overlap: each
 * waits for the one before.
 *
 * `save` sends whatever changed and returns: undefined if nothing changed,
 * null if saved, or an error message.
 */
export class Autosave {
  state = $state<'idle' | 'saving' | 'saved' | 'error'>('idle')
  error = $state<string | null>(null)

  readonly #save: () => Promise<string | null | undefined>
  readonly #delay: number
  #timer: ReturnType<typeof setTimeout> | undefined
  #chain: Promise<void> = Promise.resolve()

  constructor(save: () => Promise<string | null | undefined>, delayMs = 600) {
    this.#save = save
    this.#delay = delayMs
  }

  /** Call on every change; saves once things go quiet. */
  schedule(): void {
    clearTimeout(this.#timer)
    this.#timer = setTimeout(() => void this.flush(), this.#delay)
  }

  /** Saves now (after any save already in progress). */
  flush(): Promise<void> {
    clearTimeout(this.#timer)
    this.#chain = this.#chain.then(async () => {
      const before = this.state
      this.state = 'saving'
      try {
        const result = await this.#save()
        if (result === undefined) {
          this.state = before // nothing changed
        } else {
          this.error = result
          this.state = result ? 'error' : 'saved'
        }
      } catch (err) {
        // A save that throws must not break the queue: later saves still run.
        this.error = errorMessage(err) ?? 'Could not save.'
        this.state = 'error'
      }
    })
    return this.#chain
  }
}

/** Runs `onChange` whenever `read()`'s value changes, but not for its first value. */
export function watchChanges(read: () => unknown, onChange: () => void): void {
  let first = true
  $effect(() => {
    void read()
    if (first) {
      first = false
      return
    }
    onChange()
  })
}
