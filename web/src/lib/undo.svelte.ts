/** "Deleted … · undo" for a few seconds after something is deleted. */

const SHOW_MS = 10_000

class UndoState {
  message = $state<string | null>(null)
  busy = $state(false)
  #undo: (() => Promise<void>) | null = null
  #timer: ReturnType<typeof setTimeout> | undefined

  offer(message: string, undo: () => Promise<void>): void {
    clearTimeout(this.#timer)
    this.message = message
    this.#undo = undo
    this.#timer = setTimeout(() => this.dismiss(), SHOW_MS)
  }

  async run(): Promise<void> {
    const undo = this.#undo
    if (!undo || this.busy) return
    this.busy = true
    try {
      await undo()
    } finally {
      this.busy = false
      this.dismiss()
    }
  }

  dismiss(): void {
    clearTimeout(this.#timer)
    this.message = null
    this.#undo = null
  }
}

export const undoState = new UndoState()
