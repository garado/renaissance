const running = new WeakMap<object, { frame: number; snap: string }>()

// quick eased scroll; snapping is paused so it doesn't fight the frames
export function glide(target: HTMLElement | Window, to: { top?: number; left?: number }, ms = 160): void {
  const el = target instanceof Window ? document.scrollingElement as HTMLElement : target
  const prev = running.get(el)
  if (prev) cancelAnimationFrame(prev.frame)
  const snap = prev ? prev.snap : el.style.scrollSnapType
  el.style.scrollSnapType = 'none'
  const from = { top: el.scrollTop, left: el.scrollLeft }
  const start = performance.now()
  const frame = (now: number) => {
    const t = Math.min(1, (now - start) / ms)
    const k = 1 - (1 - t) ** 3
    if (to.top !== undefined) el.scrollTop = from.top + (to.top - from.top) * k
    if (to.left !== undefined) el.scrollLeft = from.left + (to.left - from.left) * k
    if (t < 1) running.set(el, { frame: requestAnimationFrame(frame), snap })
    else {
      running.delete(el)
      el.style.scrollSnapType = snap
    }
  }
  running.set(el, { frame: requestAnimationFrame(frame), snap })
}
