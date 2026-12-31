import { load, save } from './storage'

export interface ChoiceOption {
  id: string
  label: string
  // picks this option from the keyboard (edit window side views)
  key?: string
}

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

  cycle(step: 1 | -1): void {
    const i = this.options.findIndex((o) => o.id === this.current)
    this.set(this.options[(i + step + this.options.length) % this.options.length].id)
  }
}

// the open page's view choice, cycled with v
export const pageView: { choice: Choice | null } = { choice: null }

// the open edit window's side view
export const modalView: { choice: Choice | null } = { choice: null }

export function useModalView(choice: Choice): void {
  $effect(() => {
    modalView.choice = choice
    return () => {
      if (modalView.choice === choice) modalView.choice = null
    }
  })
}

export function usePageView(choice: Choice): void {
  $effect(() => {
    pageView.choice = choice
    return () => {
      if (pageView.choice === choice) pageView.choice = null
    }
  })
}
