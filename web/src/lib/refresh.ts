import { boardState } from './board.svelte'
import { calendarEvents } from './calendar-events.svelte'
import { calendarItems } from './calendar-items.svelte'
import { frontsState } from './fronts.svelte'
import { scheduleState } from './schedule.svelte'
import { timerState } from './timer.svelte'
import { workLogsState } from './worklogs.svelte'

export function refreshAll(): void {
  if (boardState.board) void boardState.load()
  if (frontsState.loaded) void frontsState.load()
  if (scheduleState.loaded) void scheduleState.reload()
  if (workLogsState.loaded) void workLogsState.reload()
  void timerState.load()
  calendarEvents.reload()
  calendarItems.reload()
}
