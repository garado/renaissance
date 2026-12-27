import { load, save } from './storage'

export class Collapsed {
  readonly #key: string
  keys = $state<string[]>([])

  constructor(key: string) {
    this.#key = `renaissance.${key}`
    try {
      const value: unknown = JSON.parse(load(this.#key) ?? '[]')
      if (Array.isArray(value)) this.keys = value.filter((v) => typeof v === 'string')
    } catch { }
  }

  has(key: string): boolean {
    return this.keys.includes(key)
  }

  toggle(key: string): void {
    this.set(this.has(key) ? this.keys.filter((k) => k !== key) : [...this.keys, key])
  }

  set(keys: string[]): void {
    this.keys = keys
    save(this.#key, JSON.stringify(keys))
  }
}

export const sheetCollapsed = new Collapsed('sheet.collapsed')

export const frontSheetCollapsed = new Collapsed('sheet.fronts.collapsed')

// fronts board: group ids that are expanded (collapsed by default)
export const boardGroupsOpen = new Collapsed('board.fronts.groups.open')
