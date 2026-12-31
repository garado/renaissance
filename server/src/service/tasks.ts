import { transaction } from '../db.ts';
import { notFound, badRequest } from '../errors.ts';
import { addDays } from '../time.ts';
import { ulid } from '../ulid.ts';
import { deferredUntil, effectiveDue, effectivePriority, isBlocked, isOpen, taskNeedsAction, type CampaignLike } from '../rules.ts';
import { addInterval, atPrecision, daysBetween, parseRepeat, period, shiftFuzzy, entryPeriod, firstScheduled, nextScheduled, normalizeSchedule, shiftEntry, stepEntry } from '../fuzzy.ts';
import { type S, type Task, type Query, type WriteCtx, type Created, type Row, type Changes, TASK_FIELDS, OPEN_TASK, toTask, campaignLike, ticked, diff, actionFor, taskStatusStamps, assertDates } from './shared.ts';
import { Campaigns } from './campaigns.ts';

export class Tasks extends Campaigns {
  listTasks(q: Query<'listTasks'> = {}): Task[] {
    const where: string[] = ['deleted_at IS NULL'];
    const args: unknown[] = [];
    let order = 'position, created_at';
    switch (q.view) {
      case 'today':
        where.push(`status IN ${OPEN_TASK}`, 'scheduled_on IS NOT NULL');
        break;
      case 'started':
        where.push(`status = 'started'`);
        order = 'started_at, created_at';
        break;
      case 'inbox':
        where.push(`status IN ${OPEN_TASK}`, 'campaign_id IS NULL');
        break;
    }
    if (q.campaign_id) { where.push('campaign_id = ?'); args.push(q.campaign_id); }
    if (q.status) { where.push('status = ?'); args.push(q.status); }
    if (q.scheduled_on) { where.push('scheduled_on = ?'); args.push(q.scheduled_on); }
    const tasks = this.withRules(this.all(
      `SELECT * FROM tasks ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${order}`,
      ...args,
    ).map(toTask));
    if (q.view !== 'today') return tasks;
    const today = this.today();
    const startOf = (t: Task) => period(t.scheduled_on!)?.start ?? '';
    return tasks.filter((t) => startOf(t) <= today).sort((a, b) => startOf(a).localeCompare(startOf(b)));
  }

  getTask(id: string): Task {
    const row = this.row('tasks', id);
    if (!row) throw notFound('Task', id);
    return this.withRules([toTask(row)])[0];
  }

  createTask(input: S['TaskCreate'], ctx: WriteCtx): Created<Task> {
    return transaction(this.db, () => {
      if (input.id && this.row('tasks', input.id)) {
        return { entity: this.getTask(input.id), created: false };
      }
      assertDates(input);
      const campaignId = input.campaign_id ?? null;
      if (campaignId) this.assertExists('campaigns', campaignId, 'campaign_id');
      const id = input.id ?? ulid();
      const now = this.now();
      const status = input.status ?? 'todo';
      const schedule = scheduleFrom(input) ?? [];
      const blockedBy = input.blocked_by ?? [];
      const related = input.related ?? [];
      this.assertLinks(id, blockedBy, related);
      this.run(
        `INSERT INTO tasks (id, campaign_id, title, notes, checklist, status, priority, scheduled_on, due_on, repeat, repeat_from, position,
           started_at, completed_at, created_at, updated_at, sensitive, priority_inherit, schedule, blocked_by, related)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, campaignId, input.title, input.notes ?? null, JSON.stringify(input.checklist ?? []), status, input.priority ?? null,
        firstScheduled(schedule), input.due_on ?? null, input.repeat ?? null, input.repeat_from ?? 'due',
        input.position ?? this.nextTaskPosition(campaignId),
        status === 'started' || status === 'done' ? now : null,
        status === 'done' ? now : null,
        now, now, input.sensitive ? 1 : 0, input.priority_inherit ? 1 : 0, JSON.stringify(schedule),
        JSON.stringify(blockedBy), JSON.stringify(related),
      );
      const entity = this.getTask(id);
      const frontId = this.frontOfCampaign(campaignId);
      this.appendEvent(ctx, 'task', id, 'created', frontId, campaignId, entity);
      this.touchFront(frontId);
      return { entity, created: true };
    });
  }

  updateTask(id: string, patch: S['TaskPatch'], ctx: WriteCtx): Task {
    return transaction(this.db, () => {
      const raw = this.row('tasks', id);
      if (!raw) throw notFound('Task', id);
      const current: Row = toTask(raw);
      this.assertVersion(patch.version, current, () => this.getTask(id));
      assertDates(patch);
      if (patch.campaign_id) this.assertExists('campaigns', patch.campaign_id, 'campaign_id');
      if (patch.blocked_by !== undefined || patch.related !== undefined) {
        this.assertLinks(id, patch.blocked_by ?? (current.blocked_by as string[]), patch.related ?? (current.related as string[]), [
          ...(current.blocked_by as string[]), ...(current.related as string[]),
        ]);
      }

      const schedule = scheduleFrom(patch);
      const fields: Record<string, unknown> = schedule ? { ...patch, schedule, scheduled_on: firstScheduled(schedule) } : patch;
      const changes = diff(current, fields, TASK_FIELDS);
      const del = this.deleteChange(current, patch.deleted, changes);
      const campaignId = (patch.campaign_id !== undefined ? patch.campaign_id : current.campaign_id) as string | null;
      if ('campaign_id' in changes && patch.position === undefined) {
        changes.position = [current.position, this.nextTaskPosition(campaignId)];
      }
      if ('status' in changes) {
        Object.assign(changes, taskStatusStamps(current, patch.status!, this.now()));
      }
      if (patch.completed_on !== undefined) {
        this.backdateCompletion(changes, current, (patch.status ?? current.status) as string, patch.completed_on);
      }
      let spawn: Row | null = null;
      let unspawn: string | null = null;
      if ('status' in changes && !del) {
        const linked = current.repeat_next_id ? this.row('tasks', current.repeat_next_id as string) : null;
        const live = linked && linked.deleted_at === null ? linked : null;
        if (patch.status === 'done' && ('repeat' in changes ? changes.repeat[1] : current.repeat)) {
          // an edited copy kept from an earlier tick is still the next one
          if (!live) {
            spawn = this.nextRepeat({ ...current, ...Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v[1]])) }, patch.completed_on);
            changes.repeat_next_id = [current.repeat_next_id, spawn.id];
          }
        } else if (current.status === 'done' && live && live.version === 1) {
          unspawn = live.id as string;
          changes.repeat_next_id = [current.repeat_next_id, null];
        }
      }
      if (Object.keys(changes).length === 0) return this.getTask(id);

      const batch = del ? { ...ctx, batchId: ctx.batchId ?? ulid() } : ctx;
      this.writeChanges('tasks', id, patch.version, changes);
      const frontId = this.frontOfCampaign(campaignId);
      this.appendEvent(batch, 'task', id, del === 'delete' ? 'deleted' : actionFor(changes, 'campaign_id'), frontId, campaignId, changes);
      if (spawn) this.insertRepeat(spawn, batch);
      if (unspawn) this.dropRepeat(unspawn, batch);
      if (del) {
        const restoreBatch = del === 'restore' ? this.deleteBatchOf(id) : null;
        // a log naming other tasks too stays
        this.cascade('work_logs', 'work_log', 'task_id = ? AND json_array_length(task_ids) <= 1', [id], changes.deleted_at, batch, restoreBatch);
      }
      const progressed = ('status' in changes && (patch.status === 'started' || patch.status === 'done'))
        || ('checklist' in changes && ticked(changes.checklist[1]) > ticked(changes.checklist[0]));
      if (progressed) this.touchFront(frontId);
      return this.getTask(id);
    });
  }

  // derived fields every task carries, from its campaign's settings
  protected withRules(tasks: Task[]): Task[] {
    const ids = [...new Set(tasks.map((t) => t.campaign_id).filter((id): id is string => id !== null))];
    const campaigns = new Map<string, CampaignLike>();
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      for (const r of this.all(`SELECT * FROM campaigns WHERE id IN (${chunk.map(() => '?').join(', ')})`, ...chunk)) {
        campaigns.set(r.id as string, campaignLike(r));
      }
    }
    const today = this.today();
    const openIds = tasks.some((t) => t.blocked_by.length) ? this.openTaskIds() : new Set<string>();
    return tasks.map((raw) => {
      const t = raw.schedule.length ? { ...raw, scheduled_on: nextScheduled(raw.schedule, today) } : raw;
      const c = t.campaign_id ? campaigns.get(t.campaign_id) ?? null : null;
      return {
        ...t,
        effective_priority: effectivePriority(t, c),
        effective_due: effectiveDue(t, c),
        deferred_until: deferredUntil(t, today),
        needs_action: taskNeedsAction(t, c),
        blocked: isOpen(t) && isBlocked(t.blocked_by, openIds),
      };
    });
  }

  // the next copy of a repeating task, its dates moved on
  protected nextRepeat(task: Row, doneOn?: string): Row {
    const { n, unit } = parseRepeat(task.repeat as string)!;
    const today = doneOn ?? this.today();
    const anchor = (task.due_on ?? task.scheduled_on) as string | null;
    const dates: Record<'scheduled_on' | 'due_on', string | null> = { scheduled_on: task.scheduled_on as string | null, due_on: task.due_on as string | null };
    if (!anchor) {
      dates.scheduled_on = addInterval(today, n, unit);
    } else if (task.repeat_from === 'done') {
      const shift = daysBetween(period(anchor)!.start, addInterval(today, n, unit));
      for (const f of ['scheduled_on', 'due_on'] as const) {
        const p = dates[f] ? period(dates[f]!) : null;
        if (p) dates[f] = atPrecision(addDays(p.start, shift), p.precision);
      }
    }
    let steps = 0;
    if (anchor && task.repeat_from !== 'done') {
      // skip periods already gone, so a late tick doesn't leave the next one overdue
      do {
        for (const f of ['scheduled_on', 'due_on'] as const) if (dates[f]) dates[f] = shiftFuzzy(dates[f]!, n, unit);
        steps++;
      } while (period((dates.due_on ?? dates.scheduled_on)!)!.end < today);
    }
    const old = (task.schedule as string[] | undefined) ?? [];
    let schedule: string[] = dates.scheduled_on ? [dates.scheduled_on] : [];
    if (old.length && dates.scheduled_on && task.scheduled_on) {
      if (steps > 0) {
        // by the interval itself, so monthly and yearly repeats stay on their calendar days
        schedule = old.map((v) => stepEntry(v, n, unit, steps));
      } else {
        const moved = daysBetween(entryPeriod(task.scheduled_on as string)!.start, entryPeriod(dates.scheduled_on)!.start);
        schedule = old.map((v) => shiftEntry(v, moved));
      }
    }
    const openIds = this.openTaskIds();
    const newAnchor = (dates.due_on ?? dates.scheduled_on)!;
    const moved = daysBetween(period(anchor ?? today)!.start, period(newAnchor)!.start);
    const moveDue = (v: string) => {
      const p = period(v);
      return p ? atPrecision(addDays(p.start, moved), p.precision) : v;
    };
    return {
      id: ulid(),
      campaign_id: task.campaign_id,
      title: task.title,
      notes: task.notes,
      checklist: (task.checklist as Task['checklist']).map((i) => ({
        text: i.text, done: false, ...(i.sensitive ? { sensitive: true } : {}), ...(i.due_on ? { due_on: moveDue(i.due_on) } : {}),
      })),
      sensitive: task.sensitive,
      priority_inherit: task.priority_inherit,
      priority: task.priority,
      blocked_by: (task.blocked_by as string[]).filter((id) => openIds.has(id) && id !== task.id),
      related: task.related,
      repeat: task.repeat,
      repeat_from: task.repeat_from,
      ...dates,
      scheduled_on: firstScheduled(schedule),
      schedule,
    };
  }

  protected insertRepeat(t: Row, ctx: WriteCtx): void {
    const now = this.now();
    const campaignId = t.campaign_id as string | null;
    this.run(
      `INSERT INTO tasks (id, campaign_id, title, notes, checklist, status, priority, scheduled_on, due_on, repeat, repeat_from, position,
         created_at, updated_at, sensitive, priority_inherit, schedule, blocked_by, related)
       VALUES (?, ?, ?, ?, ?, 'todo', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      t.id, campaignId, t.title, t.notes, JSON.stringify(t.checklist), t.priority, t.scheduled_on, t.due_on, t.repeat, t.repeat_from,
      this.nextTaskPosition(campaignId), now, now, t.sensitive ? 1 : 0, t.priority_inherit ? 1 : 0, JSON.stringify(t.schedule ?? []),
      JSON.stringify(t.blocked_by ?? []), JSON.stringify(t.related ?? []),
    );
    this.appendEvent(ctx, 'task', t.id as string, 'created', this.frontOfCampaign(campaignId), campaignId, this.getTask(t.id as string));
  }

  protected assertLinks(id: string, blockedBy: string[], related: string[], had: string[] = []): void {
    for (const [field, ids] of [['blocked_by', blockedBy], ['related', related]] as const) {
      if (new Set(ids).size !== ids.length) throw badRequest(`${field}: a task is listed twice`);
      for (const other of ids) {
        if (other === id) throw badRequest(`${field}: a task can't link to itself`);
        if (had.includes(other)) continue;
        const row = this.row('tasks', other);
        if (!row || row.deleted_at !== null) throw badRequest(`${field}: ${other} does not exist`);
      }
    }
    const seen = new Set<string>();
    const queue = [...blockedBy];
    while (queue.length) {
      const next = queue.pop()!;
      if (next === id) throw badRequest('blocked_by: that would make tasks wait on each other');
      if (seen.has(next)) continue;
      seen.add(next);
      const row = this.row('tasks', next);
      if (row) queue.push(...(JSON.parse(row.blocked_by as string) as string[]));
    }
  }

  // un-ticking a repeating task takes back the copy it made, if nobody touched it
  protected dropRepeat(id: string, ctx: WriteCtx): void {
    const t = this.row('tasks', id);
    if (!t || t.deleted_at !== null || t.version !== 1) return;
    const changes: Changes = { deleted_at: [null, this.now()] };
    this.writeChanges('tasks', id, 1, changes);
    const campaignId = t.campaign_id as string | null;
    this.appendEvent(ctx, 'task', id, 'deleted', this.frontOfCampaign(campaignId), campaignId, changes);
  }
}

/** the schedule a write asks for: `schedule` as given, or `scheduled_on` as a one-entry list; null when neither is sent */
function scheduleFrom(input: { schedule?: string[]; scheduled_on?: string | null }): string[] | null {
  if (input.schedule !== undefined) {
    const list = normalizeSchedule(input.schedule);
    if (!list) throw badRequest('schedule: each entry is a date or a range like 2027-03-03..2027-03-07');
    return list;
  }
  if (input.scheduled_on !== undefined) return input.scheduled_on ? [input.scheduled_on] : [];
  return null;
}
