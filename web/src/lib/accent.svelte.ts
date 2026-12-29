import { FRONT_PALETTE } from './palette'
import { load, save } from './storage'

const KEY = 'renaissance.accent'

export const accent = $state({ color: load(KEY) ?? FRONT_PALETTE[3] })

export function applyAccent(): void {
  document.documentElement.style.setProperty('--accent', accent.color)
}

export function setAccent(color: string): void {
  accent.color = color
  save(KEY, color)
  applyAccent()
}
