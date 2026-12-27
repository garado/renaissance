import { Choice, type ChoiceOption } from './choice.svelte'
import { load, save } from './storage'

export type SortDir = 'asc' | 'desc'

export interface SortOption<T> extends ChoiceOption {
  compare: (a: T, b: T) => number
}

export class Sort<T> extends Choice<SortOption<T>> {
  readonly directional: boolean
  readonly #fallback: string | undefined
  readonly #dirKey: string
  dir = $state<SortDir>('asc')

  constructor(page: string, options: SortOption<T>[], defaultId?: string, opts: { directional?: boolean; fallback?: string } = {}) {
    super(`sort.${page}`, options, defaultId)
    this.directional = opts.directional ?? false
    this.#fallback = opts.fallback
    this.#dirKey = `renaissance.sort.${page}.dir`
    if (this.directional) {
      if (load(`renaissance.sort.${page}`) === '') this.current = '' // no sort
      this.dir = load(this.#dirKey) === 'desc' ? 'desc' : 'asc'
    }
  }

  // directional: off -> asc -> desc -> off
  override set(id: string): void {
    if (!this.directional) return super.set(id)
    if (id !== this.current) {
      super.set(id)
      this.dir = 'asc'
    } else if (this.dir === 'asc') {
      this.dir = 'desc'
    } else {
      super.set('')
      this.dir = 'asc'
    }
    save(this.#dirKey, this.dir)
  }

  apply(items: readonly T[]): T[] {
    if (this.directional && this.current === '') {
      const fallback = this.options.find((o) => o.id === this.#fallback)
      return fallback ? [...items].sort(fallback.compare) : [...items]
    }
    const sorted = [...items].sort(this.option.compare)
    return this.directional && this.dir === 'desc' ? sorted.reverse() : sorted
  }
}

export function byText<T>(get: (item: T) => string, label = 'a-z', id = 'az'): SortOption<T> {
  return { id, label, compare: (a, b) => get(a).localeCompare(get(b), undefined, { sensitivity: 'base', numeric: true }) }
}

export function byRecent<T>(get: (item: T) => string | null | undefined, label: string, id: string): SortOption<T> {
  return {
    id,
    label,
    compare: (a, b) => {
      const x = get(a) ?? ''
      const y = get(b) ?? ''
      return x === y ? 0 : x < y ? 1 : -1
    },
  }
}

export function byOldest<T>(get: (item: T) => string | null | undefined, label: string, id: string): SortOption<T> {
  return {
    id,
    label,
    compare: (a, b) => {
      const x = get(a) ?? ''
      const y = get(b) ?? ''
      return x === y ? 0 : x < y ? -1 : 1
    },
  }
}
