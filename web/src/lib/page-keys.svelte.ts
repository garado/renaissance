import { glide } from './scroll-anim'

// what the open page does for shift+j/k and shift+e; read only on key press
export const pageKeys: { jump: ((dir: 1 | -1) => void) | null; toggleAll: (() => void) | null; today: (() => void) | null; showAll: (() => void) | null } = { jump: null, toggleAll: null, today: null, showAll: null }

export function usePageKeys(keys: { jump?: (dir: 1 | -1) => void; toggleAll?: () => void; today?: () => void; showAll?: () => void }): void {
  $effect(() => {
    if (keys.jump) pageKeys.jump = keys.jump
    if (keys.toggleAll) pageKeys.toggleAll = keys.toggleAll
    if (keys.today) pageKeys.today = keys.today
    if (keys.showAll) pageKeys.showAll = keys.showAll
    return () => {
      if (pageKeys.jump === keys.jump) pageKeys.jump = null
      if (pageKeys.toggleAll === keys.toggleAll) pageKeys.toggleAll = null
      if (pageKeys.today === keys.today) pageKeys.today = null
      if (pageKeys.showAll === keys.showAll) pageKeys.showAll = null
    }
  })
}

export const modalKeys: { toggleAll: (() => void) | null } = { toggleAll: null }

export function useModalToggleAll(fn: () => void): void {
  $effect(() => {
    modalKeys.toggleAll = fn
    return () => {
      if (modalKeys.toggleAll === fn) modalKeys.toggleAll = null
    }
  })
}

let heading: { box: HTMLElement | null; index: number; until: number } | null = null

// scrolls the window (or box) so the next/previous [data-jump] element sits at the top
export function jumpRows(dir: 1 | -1, box: HTMLElement | null = null): void {
  const rows = [...(box ?? document).querySelectorAll<HTMLElement>('[data-jump]')]
  if (rows.length === 0) return
  const origin = box ? box.getBoundingClientRect().top - box.scrollTop : -window.scrollY
  const tops = rows.map((r) => r.getBoundingClientRect().top - origin)
  const margin = box ? (box.querySelector<HTMLElement>('thead')?.offsetHeight ?? 0) : 16
  const at = (box ? box.scrollTop : window.scrollY) + margin
  let index: number
  if (heading && heading.box === box && performance.now() < heading.until) index = heading.index + dir
  else if (dir === 1) index = tops.findIndex((t) => t > at + 1)
  else index = tops.findLastIndex((t) => t < at - 1)
  if (index >= rows.length) index = rows.length - 1
  if (index < 0) {
    // past the first row: back to the very top, header included
    heading = { box, index: -1, until: performance.now() + 300 }
    if (box) glide(box, { top: 0 })
    glide(window, { top: 0 })
    return
  }
  heading = { box, index, until: performance.now() + 300 }
  glide(box ?? window, { top: Math.max(0, tops[index] - margin) })
}
