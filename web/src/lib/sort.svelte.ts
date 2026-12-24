import { Choice, type ChoiceOption } from './choice.svelte'

/** One way to sort a list. */
export interface SortOption<T> extends ChoiceOption {
  compare: (a: T, b: T) => number
}

/**
 * A page's sort choice. Each page passes its own options; the choice is
 * remembered per page in this browser.
 *
 *   const sort = new Sort('campaigns', [byName, byNewest, byUpdated], 'updated')
 *   const sorted = $derived(sort.apply(items))
 *   <ChoiceControl label="sort" choice={sort} />
 */
export class Sort<T> extends Choice<SortOption<T>> {
  constructor(page: string, options: SortOption<T>[], defaultId?: string) {
    super(`sort.${page}`, options, defaultId)
  }

  /** A sorted copy; the input is not changed. Ties keep their original order. */
  apply(items: readonly T[]): T[] {
    return [...items].sort(this.option.compare)
  }
}

// ---- Reusable options. `get` picks the field to sort on.

export function byText<T>(get: (item: T) => string, label = 'a-z', id = 'az'): SortOption<T> {
  return { id, label, compare: (a, b) => get(a).localeCompare(get(b), undefined, { sensitivity: 'base', numeric: true }) }
}

/** Most recent first. Works for ISO timestamps and dates; nulls go last. */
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

/** Least recent first; nulls (never) come first. */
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
