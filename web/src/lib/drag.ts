export function dropIndexAt(list: HTMLElement, y: number, draggingId: string | undefined, attr: string): number {
  const rows = [...list.querySelectorAll<HTMLElement>(`[data-${attr}]`)]
    .filter((el) => el.dataset[attr] !== draggingId)
  const i = rows.findIndex((el) => {
    const r = el.getBoundingClientRect()
    return y < r.top + r.height / 2
  })
  return i === -1 ? rows.length : i
}
