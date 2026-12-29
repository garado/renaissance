import { shortDate, today } from './dates'
import { wakeOn } from './fuzzy'

type CampaignLike = { status: string; scheduled_on: string | null; active_task_count: number; active_habit_count: number; wakes_on: string | null }

export const isAsleep = (c: { scheduled_on: string | null }) => (c.scheduled_on ? (wakeOn(c.scheduled_on) ?? '') > today() : false)

// nothing to do now: scheduled far off, or no active tasks and no active habits; never when finished
export const isDormant = (c: CampaignLike, activeTasks = c.active_task_count) =>
  c.status !== 'done' && c.status !== 'dropped' && (isAsleep(c) || (activeTasks === 0 && c.active_habit_count === 0))

export const dormantTip = (c: CampaignLike) => {
  const wakes = isAsleep(c) && c.scheduled_on ? wakeOn(c.scheduled_on) : c.wakes_on
  return wakes ? `dormant until ${shortDate(wakes)}` : 'dormant'
}
