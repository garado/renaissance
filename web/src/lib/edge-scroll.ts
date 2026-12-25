import { tick } from 'svelte'
import { slipstreamState } from './slipstream.svelte'

/** Within this many pixels of an end, load more days. */
const EDGE_PX = 600

export type Axis = 'x' | 'y'

/**
 * Loads more Slipstream days when `el` is scrolled near either end. Older days
 * are added before what's on screen, so the view is kept in place.
 */
export async function loadAtEdges(el: HTMLElement, axis: Axis, opts: { future?: boolean } = {}): Promise<void> {
  if (!slipstreamState.loaded) return
  const pos = axis === 'y' ? el.scrollTop : el.scrollLeft
  const size = axis === 'y' ? el.scrollHeight : el.scrollWidth
  const visible = axis === 'y' ? el.clientHeight : el.clientWidth
  if (pos < EDGE_PX && !slipstreamState.loadingPast) {
    const fromEnd = size - pos
    await slipstreamState.loadPast()
    await tick()
    if (axis === 'y') el.scrollTop = el.scrollHeight - fromEnd
    else el.scrollLeft = el.scrollWidth - fromEnd
  } else if (opts.future !== false && pos + visible > size - EDGE_PX) {
    await slipstreamState.loadFuture()
  }
}

/** Scrolls `el` so `target` sits in the middle. */
export function centreOn(el: HTMLElement | undefined, target: HTMLElement | null | undefined, axis: Axis): void {
  if (!el || !target) return
  if (axis === 'y') el.scrollTop = target.offsetTop - el.clientHeight / 2
  else el.scrollLeft = target.offsetLeft - el.clientWidth / 2
}
