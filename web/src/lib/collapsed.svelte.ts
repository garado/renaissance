import { load, save } from './storage'

/** Which groups (e.g. campaigns in the sheet) are collapsed, remembered in this browser. */
export class Collapsed {
  readonly #key: string
  keys = $state<string[]>([])

  constructor(key: string) {
    this.#key = `renaissance.${key}`
    try {
      const value: unknown = JSON.parse(load(this.#key) ?? '[]')
      if (Array.isArray(value)) this.keys = value.filter((v) => typeof v === 'string')
    } catch { /* bad saved value: start expanded */ }
  }

  has(key: string): boolean {
    return this.keys.includes(key)
  }

  toggle(key: string): void {
    this.set(this.has(key) ? this.keys.filter((k) => k !== key) : [...this.keys, key])
  }

  /** Collapses exactly these; [] expands everything. */
  set(keys: string[]): void {
    this.keys = keys
    save(this.#key, JSON.stringify(keys))
  }
}

/** The campaigns sheet: campaign ids, plus 'inbox'. */
export const sheetCollapsed = new Collapsed('sheet.collapsed')

/** The fronts sheet: front ids. */
export const frontSheetCollapsed = new Collapsed('sheet.fronts.collapsed')
