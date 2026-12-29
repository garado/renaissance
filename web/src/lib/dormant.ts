type CampaignLike = { status: string; open_task_count: number; active_habit_count: number }

// nothing to do: no open tasks, no active habits, and not finished
export const isDormant = (c: CampaignLike, openTasks = c.open_task_count) =>
  c.status !== 'done' && c.status !== 'dropped' && openTasks === 0 && c.active_habit_count === 0
