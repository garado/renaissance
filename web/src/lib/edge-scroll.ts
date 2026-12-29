import { tick } from 'svelte'
import { scheduleState } from './schedule.svelte'

const EDGE_PX = 600

export type Axis = 'x' | 'y'

export async function loadAtEdges(el: HTMLElement, axis: Axis, opts: { future?: boolean } = {}): Promise<void> {
  if (!scheduleState.loaded) return
  const pos = axis === 'y' ? el.scrollTop : el.scrollLeft
  const size = axis === 'y' ? el.scrollHeight : el.scrollWidth
  const visible = axis === 'y' ? el.clientHeight : el.clientWidth
  if (pos < EDGE_PX && !scheduleState.loadingPast) {
    const fromEnd = size - pos
    await scheduleState.loadPast()
    await tick()
    if (axis === 'y') el.scrollTop = el.scrollHeight - fromEnd
    else el.scrollLeft = el.scrollWidth - fromEnd
  } else if (opts.future !== false && pos + visible > size - EDGE_PX) {
    await scheduleState.loadFuture()
  }
}

export function centreOn(el: HTMLElement | undefined, target: HTMLElement | null | undefined, axis: Axis): void {
  if (!el || !target) return
  if (axis === 'y') el.scrollTop = target.offsetTop - el.clientHeight / 2
  else el.scrollLeft = target.offsetLeft - el.clientWidth / 2
}
