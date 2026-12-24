import { load, save } from './storage'

export interface ChoiceOption {
  id: string
  label: string
}

/**
 * One pick from a few options (sort order, board/list view, ...), remembered in
 * this browser under `key`. Show it with <ChoiceControl label="view" choice={...} />.
 */
export class Choice<O extends ChoiceOption = ChoiceOption> {
  readonly options: O[]
  readonly #key: string
  current = $state('')

  constructor(key: string, options: O[], defaultId: string = options[0].id) {
    this.options = options
    this.#key = `renaissance.${key}`
    const saved = load(this.#key)
    this.current = options.some((o) => o.id === saved) ? saved! : defaultId
  }

  get option(): O {
    return this.options.find((o) => o.id === this.current) ?? this.options[0]
  }

  set(id: string): void {
    this.current = id
    save(this.#key, id)
  }
}
