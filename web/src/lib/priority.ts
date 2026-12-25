import type { components } from './api-types'
import type { SortOption } from './sort.svelte'

export type Priority = NonNullable<components['schemas']['Priority']>
export const PRIORITIES: Priority[] = ['high', 'med', 'low']

/** high first, then med, then not set, then low. */
const RANK: Record<string, number> = { high: 0, med: 1, none: 2, low: 3 }
export const priorityRank = (p: Priority | null | undefined) => RANK[p ?? 'none']

/** Sort option: by priority; ties keep their current order. */
export function byPriority<T>(get: (item: T) => Priority | null | undefined, label = 'priority', id = 'priority'): SortOption<T> {
  return { id, label, compare: (a, b) => priorityRank(get(a)) - priorityRank(get(b)) }
}
