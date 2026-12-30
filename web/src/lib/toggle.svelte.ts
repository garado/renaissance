import { load, save } from './storage'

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

  get text(): string {
    return this.on ? this.onLabel : this.label
  }

  flip(): void {
    this.on = !this.on
    save(this.#key, this.on ? '1' : '0')
    this.#onChange?.(this.on)
  }
}

export function flipAll(toggles: Toggle[]): void {
  const to = !toggles.every((t) => t.on)
  for (const t of toggles) if (t.on !== to) t.flip()
}
