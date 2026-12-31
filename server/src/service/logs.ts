import { transaction } from '../db.ts';
import { badRequest, notFound } from '../errors.ts';
import { ulid } from '../ulid.ts';
import { type S, type WorkLog, type Timer, type Query, type WriteCtx, type Created, type Row, type Changes, WORK_LOG_FIELDS, toWorkLog, ticked, diff } from './shared.ts';
import { Tasks } from './tasks.ts';

export class Logs extends Tasks {
  listWorkLogs(q: Query<'listWorkLogs'> = {}): WorkLog[] {
    const where = ['w.deleted_at IS NULL'];
    const args: unknown[] = [];
    if (q.from) { where.push('w.worked_on >= ?'); args.push(q.from); }
    if (q.to) { where.push('w.worked_on <= ?'); args.push(q.to); }
    if (q.campaign_id) { where.push('w.campaign_id = ?'); args.push(q.campaign_id); }
    if (q.task_id) { where.push('EXISTS (SELECT 1 FROM json_each(w.task_ids) j WHERE j.value = ?)'); args.push(q.task_id); }
    return this.queryWorkLogs(`WHERE ${where.join(' AND ')} ORDER BY w.worked_on DESC, w.created_at DESC`, ...args);
  }

  getWorkLog(id: string): WorkLog {
    const log = this.queryWorkLogs('WHERE w.id = ?', id)[0];
    if (!log) throw notFound('Work log', id);
    return log;
  }

  protected queryWorkLogs(clause: string, ...args: unknown[]): WorkLog[] {
    return this.withTicked(this.all(
      `SELECT w.*, t.title AS task_title, n.name AS counter_name FROM work_logs w LEFT JOIN tasks t ON t.id = w.task_id
       LEFT JOIN counters n ON n.id = w.counter_id AND n.deleted_at IS NULL ${clause}`,
      ...args,
    ).map(toWorkLog));
  }

  // subtasks newly ticked on a timed log's tasks between its start and stop (or now), from the event log
  protected withTicked(logs: WorkLog[]): WorkLog[] {
    const timed = logs.filter((l) => l.task_ids.length > 0 && l.started_at);
    const ids = [...new Set(timed.flatMap((l) => l.task_ids))];
    type Item = { text: string; done: boolean };
    const changes = new Map<string, { at: string; before: Item[]; after: Item[] }[]>();
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      for (const r of this.all(
        `SELECT entity_id, at, data FROM events WHERE entity_id IN (${chunk.map(() => '?').join(', ')})
         AND entity_type = 'task' AND data LIKE '%"checklist"%' ORDER BY seq`,
        ...chunk,
      )) {
        const pair = (JSON.parse(r.data as string) as { checklist?: unknown }).checklist;
        if (!Array.isArray(pair) || pair.length !== 2 || !Array.isArray(pair[0]) || !Array.isArray(pair[1])) continue;
        const list = changes.get(r.entity_id as string) ?? [];
        list.push({ at: r.at as string, before: pair[0] as Item[], after: pair[1] as Item[] });
        changes.set(r.entity_id as string, list);
      }
    }
    const now = this.now();
    return logs.map((l) => {
      if (!l.started_at) return { ...l, ticked: [] };
      const end = l.ended_at ?? now;
      const ticked = l.task_ids.flatMap((taskId) => {
        const during = (changes.get(taskId) ?? []).filter((c) => c.at >= l.started_at! && c.at <= end);
        if (during.length === 0) return [];
        const doneBefore = new Set(during[0].before.filter((i) => i.done).map((i) => i.text));
        return during.at(-1)!.after.filter((i) => i.done && !doneBefore.has(i.text)).map((i) => i.text);
      });
      return { ...l, ticked };
    });
  }

  // tasks a log names: deduped, all live and in the log's campaign
  protected logTasks(ids: string[], campaignId: string | null): string[] {
    const unique = [...new Set(ids)];
    if (unique.length > 0 && !campaignId) throw badRequest('task_ids: journal entries have no tasks');
    for (const taskId of unique) {
      const task = this.row('tasks', taskId);
      if (!task || task.deleted_at !== null) throw badRequest(`task_ids: ${taskId} does not exist`);
      if (task.campaign_id !== campaignId) throw badRequest('task_ids: that task is in another campaign');
    }
    return unique;
  }

  createWorkLog(input: S['WorkLogCreate'], ctx: WriteCtx): Created<WorkLog> {
    return transaction(this.db, () => {
      if (input.id && this.row('work_logs', input.id)) {
        return { entity: this.getWorkLog(input.id), created: false };
      }
      const campaignId = input.campaign_id ?? null;
      if (campaignId) this.assertExists('campaigns', campaignId, 'campaign_id');
      const taskIds = this.logTasks(input.task_ids ?? (input.task_id ? [input.task_id] : []), campaignId);
      const workedOn = input.worked_on ?? this.today();
      this.assertNotFuture(workedOn);
      if (!campaignId && input.minutes) throw badRequest('minutes: journal entries have no duration');
      if (!campaignId && !input.note?.trim()) throw badRequest('note: journal entries need one');
      this.assertCounting(campaignId, input.counter_id ?? null, input.amount ?? null);
      const id = input.id ?? ulid();
      const now = this.now();
      this.run(
        `INSERT INTO work_logs (id, campaign_id, task_id, task_ids, worked_on, minutes, note, counter_id, amount, created_at, updated_at, sensitive)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, campaignId, taskIds[0] ?? null, JSON.stringify(taskIds), workedOn, input.minutes ?? null, input.note ?? null,
        input.counter_id ?? null, input.amount ?? null, now, now, input.sensitive ? 1 : 0,
      );
      const entity = this.getWorkLog(id);
      const frontId = this.frontOfCampaign(campaignId);
      this.appendEvent(ctx, 'work_log', id, 'created', frontId, campaignId, entity);
      this.touchFront(frontId);
      return { entity, created: true };
    });
  }

  updateWorkLog(id: string, patch: S['WorkLogPatch'], ctx: WriteCtx): WorkLog {
    return transaction(this.db, () => {
      const raw = this.row('work_logs', id);
      if (!raw) throw notFound('Work log', id);
      const current: Row = toWorkLog(raw);
      this.assertVersion(patch.version, current, () => this.getWorkLog(id));
      if (patch.campaign_id) this.assertExists('campaigns', patch.campaign_id, 'campaign_id');
      if (patch.worked_on !== undefined) this.assertNotFuture(patch.worked_on);

      if (patch.campaign_id !== undefined || patch.counter_id !== undefined || patch.amount !== undefined) {
        const pick = <K extends 'campaign_id' | 'counter_id' | 'amount'>(k: K) => (patch[k] !== undefined ? patch[k] : current[k]);
        this.assertCounting(pick('campaign_id') as string | null, pick('counter_id') as string | null, pick('amount') as number | null);
      }
      // tasks follow the campaign: moving the log elsewhere without naming tasks clears them
      const campaignAfter = (patch.campaign_id !== undefined ? patch.campaign_id : current.campaign_id) as string | null;
      const moved = campaignAfter !== current.campaign_id;
      const taskIds = patch.task_ids !== undefined || moved
        ? this.logTasks(patch.task_ids ?? [], campaignAfter)
        : current.task_ids as string[];
      const changes = diff(current, { ...patch, task_ids: taskIds, task_id: taskIds[0] ?? null }, WORK_LOG_FIELDS);
      const after = { ...current, ...Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v[1]])) };
      if (!after.campaign_id && after.minutes) throw badRequest('minutes: journal entries have no duration');
      if (!after.campaign_id && !(after.note as string | null)?.trim()) throw badRequest('note: journal entries need one');
      const deleting = patch.deleted === true && current.deleted_at === null;
      const restoring = patch.deleted === false && current.deleted_at !== null;
      if (deleting) changes.deleted_at = [null, this.now()];
      if (restoring) changes.deleted_at = [current.deleted_at, null];
      if (Object.keys(changes).length === 0) return this.getWorkLog(id);

      this.writeChanges('work_logs', id, patch.version, changes);
      const campaignId = (patch.campaign_id !== undefined ? patch.campaign_id : current.campaign_id) as string | null;
      this.appendEvent(ctx, 'work_log', id, deleting ? 'deleted' : 'updated',
        this.frontOfCampaign(campaignId), campaignId, changes);
      return this.getWorkLog(id);
    });
  }

  getTimer(): Timer | null {
    const row = this.get(
      `SELECT w.*, t.title AS task_title, n.name AS counter_name, c.name AS _campaign_name, c.front_id AS _front_id
       FROM work_logs w JOIN campaigns c ON c.id = w.campaign_id LEFT JOIN tasks t ON t.id = w.task_id
       LEFT JOIN counters n ON n.id = w.counter_id AND n.deleted_at IS NULL
       WHERE w.started_at IS NOT NULL AND w.ended_at IS NULL AND w.deleted_at IS NULL
       ORDER BY w.started_at DESC LIMIT 1`,
    );
    if (!row) return null;
    const { _campaign_name, _front_id, ...log } = row;
    return { log: this.withTicked([toWorkLog(log)])[0], campaign_name: _campaign_name as string, front_id: _front_id as string };
  }

  startTimer(input: { task_id?: string; campaign_id?: string }, ctx: WriteCtx): { running: Timer; stopped: WorkLog | null } {
    return transaction(this.db, () => {
      let campaignId = input.campaign_id;
      const taskId = input.task_id ?? null;
      if (taskId) {
        const task = this.row('tasks', taskId);
        if (!task || task.deleted_at !== null) throw badRequest(`task_id: ${taskId} does not exist`);
        if (!task.campaign_id) throw badRequest('Move the task into a campaign before timing it');
        campaignId = task.campaign_id as string;
      }
      if (!campaignId) throw badRequest('Give task_id or campaign_id');
      this.assertExists('campaigns', campaignId, 'campaign_id');
      const stopped = this.stopRunning(ctx);
      const id = ulid();
      const now = this.now();
      this.run(
        `INSERT INTO work_logs (id, campaign_id, task_id, task_ids, worked_on, started_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        id, campaignId, taskId, JSON.stringify(taskId ? [taskId] : []), this.today(), now, now, now,
      );
      const frontId = this.frontOfCampaign(campaignId);
      this.appendEvent(ctx, 'work_log', id, 'created', frontId, campaignId, this.getWorkLog(id));
      this.touchFront(frontId);
      return { running: this.getTimer()!, stopped };
    });
  }

  resumable(): WorkLog | null {
    if (this.getTimer()) return null;
    return this.queryWorkLogs(
      'WHERE w.started_at IS NOT NULL AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL ORDER BY w.ended_at DESC LIMIT 1',
    )[0] ?? null;
  }

  resumeTimer(ctx: WriteCtx): { running: Timer } {
    return transaction(this.db, () => {
      if (this.getTimer()) throw badRequest('A timer is already running');
      const log = this.resumable();
      if (!log) throw badRequest('There is no timed log to resume');
      const changes: Changes = { ended_at: [log.ended_at, null], minutes: [log.minutes, null] };
      this.writeChanges('work_logs', log.id, log.version, changes);
      this.appendEvent(ctx, 'work_log', log.id, 'updated', this.frontOfCampaign(log.campaign_id), log.campaign_id, changes);
      return { running: this.getTimer()! };
    });
  }

  stopTimer(ctx: WriteCtx): { stopped: WorkLog | null } {
    return transaction(this.db, () => ({ stopped: this.stopRunning(ctx) }));
  }

  protected stopRunning(ctx: WriteCtx): WorkLog | null {
    const timer = this.getTimer();
    if (!timer) return null;
    const { log } = timer;
    const now = this.now();
    const elapsed = Math.round((Date.parse(now) - Date.parse(log.started_at!)) / 60_000);
    const minutes = Math.min(Math.max(elapsed, 1), 1440);
    const changes: Changes = { ended_at: [null, now], minutes: [log.minutes, minutes] };
    this.writeChanges('work_logs', log.id, log.version, changes);
    this.appendEvent(ctx, 'work_log', log.id, 'updated', timer.front_id, log.campaign_id, changes);
    this.touchFront(timer.front_id);
    return this.getWorkLog(log.id);
  }
}
