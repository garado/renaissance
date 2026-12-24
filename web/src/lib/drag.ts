/**
 * Where a dragged item would land in a list: the index among the list's other
 * items, from the pointer's height. Items are the elements matching `selector`;
 * `attr` holds each item's id so the dragged one can be skipped.
 */
export function dropIndexAt(list: HTMLElement, y: number, draggingId: string | undefined, attr: string): number {
  const rows = [...list.querySelectorAll<HTMLElement>(`[data-${attr}]`)]
    .filter((el) => el.dataset[attr] !== draggingId)
  const i = rows.findIndex((el) => {
    const r = el.getBoundingClientRect()
    return y < r.top + r.height / 2
  })
  return i === -1 ? rows.length : i
}
