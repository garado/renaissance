import { boardState } from './board.svelte'
import { frontsState } from './fronts.svelte'
import { slipstreamState } from './slipstream.svelte'
import { timerState } from './timer.svelte'
import { workLogsState } from './worklogs.svelte'

/** Reloads every page's data that's loaded, after a change that touches many (a delete, a log). */
export function refreshAll(): void {
  if (boardState.board) void boardState.load()
  if (frontsState.loaded) void frontsState.load()
  if (slipstreamState.loaded) void slipstreamState.reload()
  if (workLogsState.loaded) void workLogsState.reload()
  void timerState.load()
}
