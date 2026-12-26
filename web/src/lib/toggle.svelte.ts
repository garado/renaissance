import { load, save } from './storage'

/**
 * An on/off setting (a filter, say), remembered in this browser under `key`.
 * `label` is the text when off; `onLabel` (default: same) the text when on.
 * `onChange` runs after each flip (e.g. to reload data the setting filters on the server).
 */
export class Toggle {
  readonly label: string
  readonly onLabel: string
  readonly #key: string
  readonly #onChange: ((on: boolean) => void) | undefined
  on = $state(false)

  constructor(key: string, label: string, opts: { onLabel?: string; initial?: boolean; onChange?: (on: boolean) => void } = {}) {
    this.#onChange = opts.onChange
    this.label = label
    this.onLabel = opts.onLabel ?? label
    this.#key = `renaissance.${key}`
    const saved = load(this.#key)
    this.on = saved === null ? (opts.initial ?? false) : saved === '1'
  }

  /** The text to show now. */
  get text(): string {
    return this.on ? this.onLabel : this.label
  }

  flip(): void {
    this.on = !this.on
    save(this.#key, this.on ? '1' : '0')
    this.#onChange?.(this.on)
  }
}
