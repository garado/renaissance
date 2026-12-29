import { sortKey } from './fuzzy'
import type { components } from './api-types'
import type { SortOption } from './sort.svelte'

export type Priority = NonNullable<components['schemas']['Priority']>
export const PRIORITIES: Priority[] = ['high', 'med', 'low']

const RANK: Record<string, number> = { high: 0, med: 1, none: 2, low: 3 }
export const priorityRank = (p: Priority | null | undefined) => RANK[p ?? 'none']

export function byPriority<T>(get: (item: T) => Priority | null | undefined, label = 'priority', id = 'priority'): SortOption<T> {
  return { id, label, compare: (a, b) => priorityRank(get(a)) - priorityRank(get(b)) }
}

export function byDueThenPriority<T extends { due_on: string | null; priority: Priority | null }>(a: T, b: T): number {
  if (a.due_on !== b.due_on) {
    if (a.due_on === null) return 1
    if (b.due_on === null) return -1
    return sortKey(a.due_on) < sortKey(b.due_on) ? -1 : 1
  }
  return priorityRank(a.priority) - priorityRank(b.priority)
}

const STATUS_RANK: Record<string, number> = { started: 0, todo: 1, done: 2, dropped: 3 }

export function byStatusDuePriorityName<T extends { status: string; title: string; due_on: string | null; priority: Priority | null }>(a: T, b: T): number {
  return (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9)
    || byDueThenPriority(a, b)
    || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
}

