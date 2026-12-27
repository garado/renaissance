import { errorMessage } from './session.svelte'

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

  schedule(): void {
    clearTimeout(this.#timer)
    this.#timer = setTimeout(() => void this.flush(), this.#delay)
  }

  flush(): Promise<void> {
    clearTimeout(this.#timer)
    this.#chain = this.#chain.then(async () => {
      const before = this.state
      this.state = 'saving'
      try {
        const result = await this.#save()
        if (result === undefined) {
          this.state = before
        } else {
          this.error = result
          this.state = result ? 'error' : 'saved'
        }
      } catch (err) {
        // keep the queue going if a save throws
        this.error = errorMessage(err) ?? 'Could not save.'
        this.state = 'error'
      }
    })
    return this.#chain
  }
}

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
