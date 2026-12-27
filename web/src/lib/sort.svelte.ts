import { Choice, type ChoiceOption } from './choice.svelte'

export interface SortOption<T> extends ChoiceOption {
  compare: (a: T, b: T) => number
}

export class Sort<T> extends Choice<SortOption<T>> {
  constructor(page: string, options: SortOption<T>[], defaultId?: string) {
    super(`sort.${page}`, options, defaultId)
  }

  apply(items: readonly T[]): T[] {
    return [...items].sort(this.option.compare)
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
