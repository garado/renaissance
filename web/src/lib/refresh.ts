import { calendarEvents } from './calendar-events.svelte'
import { store } from './store.svelte'
import { scheduleState } from './schedule.svelte'
import { timerState } from './timer.svelte'
import { workLogsState } from './worklogs.svelte'

export function refreshAll(): void {
  void store.sync()
  if (scheduleState.loaded) void scheduleState.reload()
  if (workLogsState.loaded) void workLogsState.reload()
  void timerState.load()
  calendarEvents.reload()
}
