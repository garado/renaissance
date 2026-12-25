import { load, save } from './storage'

/**
 * An on/off setting (a filter, say), remembered in this browser under `key`.
 * `label` is the text when off; `onLabel` (default: same) the text when on.
 */
export class Toggle {
  readonly label: string
  readonly onLabel: string
  readonly #key: string
  on = $state(false)

  constructor(key: string, label: string, opts: { onLabel?: string; initial?: boolean } = {}) {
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
  }
}
