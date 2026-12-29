import { glide } from './scroll-anim'

// what the open page does for shift+j/k and shift+e; read only on key press
export const pageKeys: { jump: ((dir: 1 | -1) => void) | null; toggleAll: (() => void) | null } = { jump: null, toggleAll: null }

export function usePageKeys(keys: { jump?: (dir: 1 | -1) => void; toggleAll?: () => void }): void {
  $effect(() => {
    if (keys.jump) pageKeys.jump = keys.jump
    if (keys.toggleAll) pageKeys.toggleAll = keys.toggleAll
    return () => {
      if (pageKeys.jump === keys.jump) pageKeys.jump = null
      if (pageKeys.toggleAll === keys.toggleAll) pageKeys.toggleAll = null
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
  const margin = box ? 0 : 16
  const at = (box ? box.scrollTop : window.scrollY) + margin
  let index: number
  if (heading && heading.box === box && performance.now() < heading.until) index = heading.index + dir
  else if (dir === 1) index = tops.findIndex((t) => t > at + 1)
  else index = tops.findLastIndex((t) => t < at - 1)
  if (index < 0 || index >= rows.length) index = dir === 1 ? rows.length - 1 : 0
  heading = { box, index, until: performance.now() + 300 }
  glide(box ?? window, { top: Math.max(0, tops[index] - margin) })
}
