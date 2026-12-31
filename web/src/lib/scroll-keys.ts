import { glide } from './scroll-anim'

// gg / G: jump the scroll box under the pointer to its top or bottom;
// with none under the pointer, every scroll box in the open window (or page)

let pointer: { x: number; y: number } | null = null
window.addEventListener('pointermove', (e) => (pointer = { x: e.clientX, y: e.clientY }), { passive: true })

function scrolls(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement) || el.scrollHeight <= el.clientHeight + 1) return false
  const y = getComputedStyle(el).overflowY
  return y === 'auto' || y === 'scroll'
}

export function scrollEnd(dir: 'top' | 'bottom'): void {
  const scope = document.querySelector<HTMLElement>('dialog[open]') ?? document.body
  const to = (el: HTMLElement | Window) => {
    const box = el instanceof Window ? (document.scrollingElement as HTMLElement) : el
    glide(el, { top: dir === 'top' ? 0 : box.scrollHeight })
  }

  let el = pointer ? document.elementFromPoint(pointer.x, pointer.y) : null
  while (el && scope.contains(el) && !scrolls(el)) el = el.parentElement
  if (el && scope.contains(el)) return to(el as HTMLElement)

  const boxes = [scope, ...scope.querySelectorAll('*')].filter(scrolls)
  boxes.forEach(to)
  const page = document.scrollingElement as HTMLElement
  if (scope === document.body && page.scrollHeight > page.clientHeight + 1) to(window)
}
