import { load, save } from './storage'

export type SortKey = string | number | null
export type SortDir = 'asc' | 'desc'

export class SheetSort {
  by = $state<{ col: string; dir: SortDir } | null>(null)
  readonly #key: string

  constructor(key: string, columns: string[]) {
    this.#key = `renaissance.${key}`
    const [col, dir] = (load(this.#key) ?? '').split(':')
    if (columns.includes(col) && (dir === 'asc' || dir === 'desc')) this.by = { col, dir }
  }

  cycle(col: string): void {
    const by = this.by
    this.by = by?.col !== col ? { col, dir: 'asc' } : by.dir === 'asc' ? { col, dir: 'desc' } : null
    save(this.#key, this.by && `${this.by.col}:${this.by.dir}`)
  }

  sorted<T>(items: T[], keyOf: (col: string) => ((item: T) => SortKey) | undefined): T[] {
    const by = this.by
    const key = by && keyOf(by.col)
    if (!by || !key) return items
    return [...items].sort((a, b) => compareKeys(key(a), key(b), by.dir))
  }
}

export function compareKeys(a: SortKey, b: SortKey, dir: SortDir): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1
  const n = typeof a === 'string' && typeof b === 'string'
    ? a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })
    : (a as number) - (b as number)
  return dir === 'asc' ? n : -n
}
