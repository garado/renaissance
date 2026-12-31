import type { components, operations } from '../api-types.ts';
import { badRequest } from '../errors.ts';
import type { CampaignLike } from '../rules.ts';
import { period } from '../fuzzy.ts';

export type S = components['schemas'];
export type Front = S['Front'];
export type Campaign = S['Campaign'];
export type Task = S['Task'];
export type Event = S['Event'];
export type WorkLog = S['WorkLog'];
export type CampaignGroup = S['CampaignGroup'];
export type Timer = NonNullable<S['Timer']>;
export type ScheduleItem = S['ScheduleItem'];
export type Settings = S['Settings'];
export type Client = S['Client'];
export type Habit = S['Habit'];
export type Counter = S['Counter'];
export type EntityType = S['EntityType'];
export type EventAction = S['EventAction'];

export type Query<Op extends keyof operations> = NonNullable<operations[Op]['parameters']['query']>;

export interface WriteCtx {
  source: string;
  batchId?: string | null;
}

export interface Created<T> {
  entity: T;
  created: boolean;
}

export type Row = Record<string, unknown>;
export type Table = 'fronts' | 'campaigns' | 'campaign_groups' | 'tasks' | 'work_logs' | 'habits' | 'counters';
export type Changes = Record<string, [unknown, unknown]>;

export const FRONT_FIELDS = ['slug', 'name', 'description', 'status', 'color', 'position'] as const;
export const CAMPAIGN_FIELDS = ['front_id', 'group_id', 'kind', 'name', 'description', 'status', 'priority', 'due_on', 'scheduled_on', 'position', 'tasks_inherit_priority', 'tasks_inherit_dates', 'blocked_by'] as const;
export const TASK_FIELDS = ['campaign_id', 'title', 'notes', 'checklist', 'status', 'priority', 'scheduled_on', 'due_on', 'repeat', 'repeat_from', 'position', 'sensitive', 'priority_inherit', 'schedule', 'blocked_by', 'related'] as const;
export const WORK_LOG_FIELDS = ['campaign_id', 'task_id', 'task_ids', 'worked_on', 'minutes', 'note', 'counter_id', 'amount', 'sensitive'] as const;
export const COUNTER_FIELDS = ['name', 'measure', 'target', 'period', 'window_days', 'position'] as const;
export const GROUP_FIELDS = ['name', 'position'] as const;
export const HABIT_FIELDS = ['campaign_id', 'name', 'per_week', 'status', 'position'] as const;

export const OPEN_TASK = `('todo', 'started')`;

export const FRONT_PALETTE = [
  '#e06c75', '#e5a04b', '#d8c25a', '#7fb87f', '#5fb3b3', '#6f9fd8', '#a689d9', '#d97fb3',
] as const;


// sqlite stores booleans as 0/1; rows pass through these once, on the way out and before diffing
export const flag = (v: unknown) => v === 1 || v === true;

export function toTask(row: Row): Task {
  return {
    ...(row as Task), checklist: JSON.parse(row.checklist as string), sensitive: flag(row.sensitive), priority_inherit: flag(row.priority_inherit),
    schedule: row.schedule ? JSON.parse(row.schedule as string) : [],
    blocked_by: row.blocked_by ? JSON.parse(row.blocked_by as string) : [],
    related: row.related ? JSON.parse(row.related as string) : [],
  };
}

export function campaignRow(row: Row): Row {
  return {
    ...row, tasks_inherit_priority: flag(row.tasks_inherit_priority), tasks_inherit_dates: flag(row.tasks_inherit_dates),
    blocked_by: Array.isArray(row.blocked_by) ? row.blocked_by : JSON.parse((row.blocked_by as string) || '[]'),
  };
}

export function campaignLike(r: Row): CampaignLike {
  const c = campaignRow(r);
  return {
    kind: c.kind as string, status: c.status as string, priority: c.priority as CampaignLike['priority'],
    scheduled_on: c.scheduled_on as string | null, due_on: c.due_on as string | null,
    tasks_inherit_priority: c.tasks_inherit_priority as boolean, tasks_inherit_dates: c.tasks_inherit_dates as boolean,
  };
}

export function toWorkLog(row: Row): WorkLog {
  return {
    ...(row as WorkLog), sensitive: flag(row.sensitive),
    task_ids: Array.isArray(row.task_ids) ? row.task_ids : JSON.parse((row.task_ids as string) || '[]'),
  };
}

export function toColumn(value: unknown): unknown {
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value !== null && typeof value === 'object' ? JSON.stringify(value) : value;
}

export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  return typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b);
}

export function ticked(checklist: unknown): number {
  return (checklist as Task['checklist']).filter((i) => i.done).length;
}

export function diff(current: Row, patch: Record<string, unknown>, fields: readonly string[]): Changes {
  const changes: Changes = {};
  for (const f of fields) {
    if (patch[f] !== undefined && !same(patch[f], current[f])) changes[f] = [current[f], patch[f]];
  }
  return changes;
}

export function actionFor(changes: Changes, moveField: string | null): EventAction {
  if ('status' in changes) return 'status_changed';
  if (moveField && moveField in changes) return 'moved';
  if (Object.keys(changes).every((k) => k === 'position')) return 'reordered';
  return 'updated';
}

export function stamp(changes: Changes, current: Row, field: string, value: unknown): void {
  if (current[field] !== value) changes[field] = [current[field], value];
}

export function taskStatusStamps(current: Row, status: Task['status'], now: string): Changes {
  const c: Changes = {};
  if (status === 'todo') { stamp(c, current, 'started_at', null); stamp(c, current, 'completed_at', null); }
  if (status === 'started') { stamp(c, current, 'started_at', current.started_at ?? now); stamp(c, current, 'completed_at', null); }
  if (status === 'done') { stamp(c, current, 'started_at', current.started_at ?? now); stamp(c, current, 'completed_at', now); }
  if (status === 'dropped') stamp(c, current, 'completed_at', null);
  return c;
}

export function campaignStatusStamps(current: Row, status: Campaign['status'], now: string): Changes {
  const c: Changes = {};
  if (status === 'active' || status === 'done') stamp(c, current, 'started_at', current.started_at ?? now);
  stamp(c, current, 'completed_at', status === 'done' ? now : null);
  return c;
}

export function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

export function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(it);
  }
  return m;
}

export function assertKindStatus(kind: Campaign['kind'], status: Campaign['status']): void {
  if (kind === 'ongoing' && status === 'done') throw badRequest('an ongoing campaign is never done');
}

export function assertDates(input: { due_on?: string | null; scheduled_on?: string | null }): void {
  for (const field of ['due_on', 'scheduled_on'] as const) {
    const value = input[field];
    if (value && !period(value)) throw badRequest(`${field}: ${value} is not a real date`);
  }
}

// rolling counters need their window; other periods have none
export function counterWindow(period: Counter['period'], windowDays: number | null): number | null {
  if (period !== 'rolling') return null;
  if (!windowDays) throw badRequest('window_days: a rolling counter needs a number of days');
  return windowDays;
}
