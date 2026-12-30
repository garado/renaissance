import { wakeOn } from './fuzzy.ts';

type Priority = 'high' | 'med' | 'low' | null;

export interface TaskLike {
  status: string;
  priority: Priority;
  priority_inherit: boolean;
  scheduled_on: string | null;
  due_on: string | null;
}

export interface CampaignLike {
  kind: string;
  status: string;
  priority: Priority;
  scheduled_on: string | null;
  due_on: string | null;
  tasks_inherit_priority: boolean;
  tasks_inherit_dates: boolean;
}

export const isOpen = (t: { status: string }) => t.status === 'todo' || t.status === 'started';
export const isLive = (c: { status: string }) => c.status !== 'done' && c.status !== 'dropped';

// an inheriting task takes its campaign's; then its own; then the campaign's if it hands it down
export function effectivePriority(t: TaskLike, c: CampaignLike | null): Priority {
  if (c && t.priority_inherit) return c.priority;
  return t.priority ?? (c?.tasks_inherit_priority ? c.priority : null);
}

export function effectiveDue(t: TaskLike, c: CampaignLike | null): string | null {
  return t.due_on ?? (c?.tasks_inherit_dates ? c.due_on : null);
}

export const isBlocked = (blockedBy: string[], openIds: Set<string>) => blockedBy.some((id) => openIds.has(id));

/** when an open task scheduled far off wakes; null when it isn't deferred */
export function deferredUntil(t: TaskLike, today: string): string | null {
  if (!isOpen(t) || !t.scheduled_on) return null;
  const wakes = wakeOn(t.scheduled_on);
  return wakes && wakes > today ? wakes : null;
}

/** open, and missing a priority, or both dates unless its campaign covers them */
export function taskNeedsAction(t: TaskLike, c: CampaignLike | null): boolean {
  if (!isOpen(t)) return false;
  if (!effectivePriority(t, c)) return true;
  return !c?.tasks_inherit_dates && !t.scheduled_on && !t.due_on;
}

/** live, and missing a priority, or both dates; ongoing campaigns never finish, so they only need a priority */
export function campaignNeedsAction(c: CampaignLike): boolean {
  if (!isLive(c)) return false;
  if (!c.priority) return true;
  return c.kind !== 'ongoing' && !c.scheduled_on && !c.due_on;
}
