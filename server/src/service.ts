/**
 * All business logic. Every write goes through here and, in one transaction:
 * updates the row, appends exactly one event, and (if the change is progress)
 * updates the front's last_touched_at.
 */
import type { components, operations } from './api-types.ts';
import { type Db, transaction } from './db.ts';
import { ApiError, badRequest, notFound } from './errors.ts';
import { type Clock, addDays, iso, localDate, startOfLocalDay, systemClock } from './time.ts';
import { ulid } from './ulid.ts';

type S = components['schemas'];
export type Front = S['Front'];
export type Campaign = S['Campaign'];
export type Task = S['Task'];
export type Event = S['Event'];
export type WorkLog = S['WorkLog'];
export type CampaignGroup = S['CampaignGroup'];
export type Timer = NonNullable<S['Timer']>;
export type SlipstreamItem = S['SlipstreamItem'];
type EntityType = S['EntityType'];
type EventAction = S['EventAction'];

type Query<Op extends keyof operations> = NonNullable<operations[Op]['parameters']['query']>;

/** Who is writing, and which user action the write belongs to. */
export interface WriteCtx {
  source: string;
  batchId?: string | null;
}

export interface Created<T> {
  entity: T;
  created: boolean;
}

type Row = Record<string, unknown>;
type Table = 'fronts' | 'campaigns' | 'campaign_groups' | 'tasks' | 'work_logs';
type Changes = Record<string, [unknown, unknown]>;

const FRONT_FIELDS = ['slug', 'name', 'description', 'status', 'color', 'position'] as const;
const CAMPAIGN_FIELDS = ['front_id', 'group_id', 'name', 'description', 'status', 'priority', 'due_on', 'position'] as const;
const TASK_FIELDS = ['campaign_id', 'title', 'notes', 'checklist', 'status', 'priority', 'scheduled_on', 'due_on', 'position'] as const;
const WORK_LOG_FIELDS = ['campaign_id', 'worked_on', 'minutes', 'note'] as const;
const GROUP_FIELDS = ['name', 'position'] as const;

const OPEN_TASK = `('todo', 'started')`;

/** Default front colours, in order. Same list as migration 002. */
export const FRONT_PALETTE = [
  '#e06c75', '#e5a04b', '#d8c25a', '#7fb87f', '#5fb3b3', '#6f9fd8', '#a689d9', '#d97fb3',
] as const;

export class Service {
  readonly db: Db;
  readonly timezone: string;
  readonly clock: Clock;

  constructor(db: Db, opts: { timezone: string; clock?: Clock }) {
    this.db = db;
    this.timezone = opts.timezone;
    this.clock = opts.clock ?? systemClock;
  }

  now(): string {
    return iso(this.clock.now());
  }

  today(): string {
    return localDate(this.clock.now(), this.timezone);
  }

  // ---------------------------------------------------------------- fronts

  listFronts(q: Query<'listFronts'> = {}): Front[] {
    const rows = q.status
      ? this.all('SELECT * FROM fronts WHERE status = ? ORDER BY position, created_at', q.status)
      : this.all('SELECT * FROM fronts ORDER BY position, created_at');
    return this.hydrateFronts(rows);
  }

  getFront(id: string): Front {
    const row = this.row('fronts', id);
    if (!row) throw notFound('Front', id);
    return this.hydrateFronts([row])[0];
  }

  createFront(input: S['FrontCreate'], ctx: WriteCtx): Created<Front> {
    return transaction(this.db, () => {
      if (input.id && this.row('fronts', input.id)) {
        return { entity: this.getFront(input.id), created: false };
      }
      this.assertSlugFree(input.slug);
      const id = input.id ?? ulid();
      const now = this.now();
      this.run(
        `INSERT INTO fronts (id, slug, name, description, status, color, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, input.slug, input.name, input.description ?? null, input.status ?? 'active',
        input.color ?? this.nextColor(),
        input.position ?? this.nextPosition('SELECT MAX(position) p FROM fronts'), now, now,
      );
      const entity = this.getFront(id);
      this.appendEvent(ctx, 'front', id, 'created', id, null, entity);
      return { entity, created: true };
    });
  }

  updateFront(id: string, patch: S['FrontPatch'], ctx: WriteCtx): Front {
    return transaction(this.db, () => {
      const current = this.row('fronts', id);
      if (!current) throw notFound('Front', id);
      this.assertVersion(patch.version, current, () => this.getFront(id));
      const changes = diff(current, patch, FRONT_FIELDS);
      if (Object.keys(changes).length === 0) return this.getFront(id);
      if ('slug' in changes) this.assertSlugFree(patch.slug!);
      this.writeChanges('fronts', id, patch.version, changes);
      this.appendEvent(ctx, 'front', id, actionFor(changes, null), id, null, changes);
      return this.getFront(id);
    });
  }

  // ------------------------------------------------------------- campaigns

  listCampaigns(q: Query<'listCampaigns'> = {}): Campaign[] {
    const where: string[] = ['c.deleted_at IS NULL'];
    const args: unknown[] = [];
    if (q.status) { where.push('c.status = ?'); args.push(q.status); }
    if (q.front_id) { where.push('c.front_id = ?'); args.push(q.front_id); }
    return this.hydrateCampaigns(this.all(
      `SELECT c.* FROM campaigns c JOIN fronts f ON f.id = c.front_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY f.position, c.position, c.created_at`,
      ...args,
    ));
  }

  getCampaign(id: string): Campaign {
    const row = this.row('campaigns', id);
    if (!row) throw notFound('Campaign', id);
    return this.hydrateCampaigns([row])[0];
  }

  createCampaign(input: S['CampaignCreate'], ctx: WriteCtx): Created<Campaign> {
    return transaction(this.db, () => {
      if (input.id && this.row('campaigns', input.id)) {
        return { entity: this.getCampaign(input.id), created: false };
      }
      this.assertExists('fronts', input.front_id, 'front_id');
      if (input.group_id) this.assertGroup(input.group_id, input.front_id);
      const tags = this.normalizeTags(input.tag_front_ids ?? [], input.front_id);
      const id = input.id ?? ulid();
      const now = this.now();
      const status = input.status ?? 'next';
      this.run(
        `INSERT INTO campaigns (id, front_id, group_id, name, description, status, priority, due_on, position,
           started_at, completed_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, input.front_id, input.group_id ?? null, input.name, input.description ?? null, status, input.priority ?? null, input.due_on ?? null,
        input.position ?? this.nextPosition('SELECT MAX(position) p FROM campaigns WHERE front_id = ?', input.front_id),
        status === 'active' || status === 'done' ? now : null,
        status === 'done' ? now : null,
        now, now,
      );
      this.setTags(id, tags);
      const entity = this.getCampaign(id);
      this.appendEvent(ctx, 'campaign', id, 'created', input.front_id, id, entity);
      this.touchFront(input.front_id);
      return { entity, created: true };
    });
  }

  updateCampaign(id: string, patch: S['CampaignPatch'], ctx: WriteCtx): Campaign {
    return transaction(this.db, () => {
      const current = this.row('campaigns', id);
      if (!current) throw notFound('Campaign', id);
      this.assertVersion(patch.version, current, () => this.getCampaign(id));
      if (patch.front_id !== undefined) this.assertExists('fronts', patch.front_id, 'front_id');

      const changes = diff(current, patch, CAMPAIGN_FIELDS);
      const frontId = (patch.front_id ?? current.front_id) as string;
      if ('front_id' in changes && patch.position === undefined) {
        changes.position = [current.position, this.nextPosition(
          'SELECT MAX(position) p FROM campaigns WHERE front_id = ?', frontId)];
      }
      // A group belongs to one front: moving fronts leaves the group unless a new one is given.
      if ('front_id' in changes && patch.group_id === undefined && current.group_id !== null) {
        changes.group_id = [current.group_id, null];
      }
      const groupId = (changes.group_id ? changes.group_id[1] : current.group_id) as string | null;
      if (groupId && ('group_id' in changes || 'front_id' in changes)) this.assertGroup(groupId, frontId);
      const del = this.deleteChange(current, patch.deleted, changes);
      if ('status' in changes) {
        Object.assign(changes, campaignStatusStamps(current, patch.status!, this.now()));
      }

      const oldTags = this.tagsOf(id);
      const newTags = patch.tag_front_ids !== undefined || 'front_id' in changes
        ? this.normalizeTags(patch.tag_front_ids ?? oldTags, frontId)
        : oldTags;
      const tagsChanged = !sameList(oldTags, newTags);
      if (tagsChanged) changes.tag_front_ids = [oldTags, newTags];

      if (Object.keys(changes).length === 0) return this.getCampaign(id);

      const batch = del ? { ...ctx, batchId: ctx.batchId ?? ulid() } : ctx;
      const { tag_front_ids: _, ...columnChanges } = changes;
      this.writeChanges('campaigns', id, patch.version, columnChanges);
      if (tagsChanged) this.setTags(id, newTags);
      this.appendEvent(batch, 'campaign', id, del === 'delete' ? 'deleted' : actionFor(changes, 'front_id'), frontId, id, changes);
      // Its tasks and work logs go (and come back) with it.
      if (del) {
        const restoreBatch = del === 'restore' ? this.deleteBatchOf(id) : null;
        this.cascade('tasks', 'task', 'campaign_id = ?', [id], changes.deleted_at, batch, restoreBatch);
        this.cascade('work_logs', 'work_log', 'campaign_id = ?', [id], changes.deleted_at, batch, restoreBatch);
      }
      if ('status' in changes) this.touchFront(frontId);
      return this.getCampaign(id);
    });
  }

  // ------------------------------------------------------- campaign groups

  listCampaignGroups(q: Query<'listCampaignGroups'> = {}): CampaignGroup[] {
    return (q.front_id
      ? this.all('SELECT * FROM campaign_groups WHERE deleted_at IS NULL AND front_id = ? ORDER BY position, created_at', q.front_id)
      : this.all(
        `SELECT g.* FROM campaign_groups g JOIN fronts f ON f.id = g.front_id
         WHERE g.deleted_at IS NULL ORDER BY f.position, g.position, g.created_at`,
      )) as CampaignGroup[];
  }

  getCampaignGroup(id: string): CampaignGroup {
    const row = this.row('campaign_groups', id);
    if (!row) throw notFound('Campaign group', id);
    return row as CampaignGroup;
  }

  createCampaignGroup(input: S['CampaignGroupCreate'], ctx: WriteCtx): Created<CampaignGroup> {
    return transaction(this.db, () => {
      if (input.id && this.row('campaign_groups', input.id)) {
        return { entity: this.getCampaignGroup(input.id), created: false };
      }
      this.assertExists('fronts', input.front_id, 'front_id');
      const name = input.name.trim();
      this.assertGroupNameFree(input.front_id, name, null);
      const id = input.id ?? ulid();
      const now = this.now();
      this.run(
        `INSERT INTO campaign_groups (id, front_id, name, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
        id, input.front_id, name,
        input.position ?? this.nextPosition('SELECT MAX(position) p FROM campaign_groups WHERE front_id = ?', input.front_id),
        now, now,
      );
      const entity = this.getCampaignGroup(id);
      this.appendEvent(ctx, 'campaign_group', id, 'created', input.front_id, null, entity);
      return { entity, created: true };
    });
  }

  /**
   * Renames, reorders, deletes or restores a group. Deleting ungroups its
   * campaigns (in the same batch); restoring regroups the ones that delete ungrouped.
   */
  updateCampaignGroup(id: string, patch: S['CampaignGroupPatch'], ctx: WriteCtx): CampaignGroup {
    return transaction(this.db, () => {
      const current = this.row('campaign_groups', id);
      if (!current) throw notFound('Campaign group', id);
      this.assertVersion(patch.version, current, () => this.getCampaignGroup(id));
      const name = patch.name?.trim();
      const changes = diff(current, { ...patch, name }, GROUP_FIELDS);
      const frontId = current.front_id as string;
      const del = this.deleteChange(current, patch.deleted, changes);
      if ('name' in changes && current.deleted_at === null) this.assertGroupNameFree(frontId, name!, id);
      if (del === 'restore') this.assertGroupNameFree(frontId, (name ?? current.name) as string, id);
      if (Object.keys(changes).length === 0) return this.getCampaignGroup(id);

      const batch = del ? { ...ctx, batchId: ctx.batchId ?? ulid() } : ctx;
      this.writeChanges('campaign_groups', id, patch.version, changes);
      this.appendEvent(batch, 'campaign_group', id, del === 'delete' ? 'deleted' : actionFor(changes, null), frontId, null, changes);
      if (del === 'delete') {
        for (const c of this.all('SELECT id, version FROM campaigns WHERE group_id = ?', id)) {
          this.setCampaignGroup(c, id, null, frontId, batch);
        }
      }
      if (del === 'restore') {
        const ungrouped = this.all(
          `SELECT id, version FROM campaigns WHERE group_id IS NULL AND front_id = ? AND id IN (
             SELECT entity_id FROM events WHERE batch_id = ? AND entity_type = 'campaign')`,
          frontId, this.deleteBatchOf(id) ?? '',
        );
        for (const c of ungrouped) this.setCampaignGroup(c, null, id, frontId, batch);
      }
      return this.getCampaignGroup(id);
    });
  }

  private setCampaignGroup(c: Row, from: string | null, to: string | null, frontId: string, ctx: WriteCtx): void {
    const change: Changes = { group_id: [from, to] };
    this.writeChanges('campaigns', c.id as string, c.version as number, change);
    this.appendEvent(ctx, 'campaign', c.id as string, 'updated', frontId, c.id as string, change);
  }

  /** A group the campaign can join: exists, not deleted, and in the campaign's front. */
  private assertGroup(groupId: string, frontId: string): void {
    const g = this.row('campaign_groups', groupId);
    if (!g || g.deleted_at !== null) throw badRequest(`group_id:  does not exist`);
    if (g.front_id !== frontId) throw badRequest(`group_id:  belongs to another front`);
  }

  /** Group names are unique within a front (ignoring case), among groups not deleted. */
  private assertGroupNameFree(frontId: string, name: string, exceptId: string | null): void {
    if (this.get(
      'SELECT 1 FROM campaign_groups WHERE front_id = ? AND deleted_at IS NULL AND lower(name) = lower(?) AND id IS NOT ?',
      frontId, name, exceptId,
    )) throw new ApiError('conflict', `a group named "" already exists in this front`);
  }

  // ----------------------------------------------------------------- tasks

  listTasks(q: Query<'listTasks'> = {}): Task[] {
    const where: string[] = ['deleted_at IS NULL'];
    const args: unknown[] = [];
    let order = 'position, created_at';
    switch (q.view) {
      case 'today':
        where.push(`status IN ${OPEN_TASK}`, 'scheduled_on <= ?');
        args.push(this.today());
        order = 'scheduled_on, position, created_at';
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
    return this.all(
      `SELECT * FROM tasks ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${order}`,
      ...args,
    ).map(toTask);
  }

  getTask(id: string): Task {
    const row = this.row('tasks', id);
    if (!row) throw notFound('Task', id);
    return toTask(row);
  }

  createTask(input: S['TaskCreate'], ctx: WriteCtx): Created<Task> {
    return transaction(this.db, () => {
      if (input.id && this.row('tasks', input.id)) {
        return { entity: this.getTask(input.id), created: false };
      }
      const campaignId = input.campaign_id ?? null;
      if (campaignId) this.assertExists('campaigns', campaignId, 'campaign_id');
      const id = input.id ?? ulid();
      const now = this.now();
      const status = input.status ?? 'todo';
      this.run(
        `INSERT INTO tasks (id, campaign_id, title, notes, checklist, status, priority, scheduled_on, due_on, position,
           started_at, completed_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, campaignId, input.title, input.notes ?? null, JSON.stringify(input.checklist ?? []), status, input.priority ?? null,
        input.scheduled_on ?? null, input.due_on ?? null,
        input.position ?? this.nextTaskPosition(campaignId),
        status === 'started' || status === 'done' ? now : null,
        status === 'done' ? now : null,
        now, now,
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
      if (patch.campaign_id) this.assertExists('campaigns', patch.campaign_id, 'campaign_id');

      const changes = diff(current, patch, TASK_FIELDS);
      const del = this.deleteChange(current, patch.deleted, changes);
      const campaignId = (patch.campaign_id !== undefined ? patch.campaign_id : current.campaign_id) as string | null;
      if ('campaign_id' in changes && patch.position === undefined) {
        changes.position = [current.position, this.nextTaskPosition(campaignId)];
      }
      if ('status' in changes) {
        Object.assign(changes, taskStatusStamps(current, patch.status!, this.now()));
      }
      if (Object.keys(changes).length === 0) return this.getTask(id);

      const batch = del ? { ...ctx, batchId: ctx.batchId ?? ulid() } : ctx;
      this.writeChanges('tasks', id, patch.version, changes);
      const frontId = this.frontOfCampaign(campaignId);
      this.appendEvent(batch, 'task', id, del === 'delete' ? 'deleted' : actionFor(changes, 'campaign_id'), frontId, campaignId, changes);
      if (del) {
        const restoreBatch = del === 'restore' ? this.deleteBatchOf(id) : null;
        this.cascade('work_logs', 'work_log', 'task_id = ?', [id], changes.deleted_at, batch, restoreBatch);
      }
      const progressed = ('status' in changes && (patch.status === 'started' || patch.status === 'done'))
        || ('checklist' in changes && ticked(changes.checklist[1]) > ticked(changes.checklist[0]));
      if (progressed) this.touchFront(frontId);
      return this.getTask(id);
    });
  }

  // ------------------------------------------------------------- work logs

  listWorkLogs(q: Query<'listWorkLogs'> = {}): WorkLog[] {
    const where = ['w.deleted_at IS NULL'];
    const args: unknown[] = [];
    if (q.from) { where.push('w.worked_on >= ?'); args.push(q.from); }
    if (q.to) { where.push('w.worked_on <= ?'); args.push(q.to); }
    if (q.campaign_id) { where.push('w.campaign_id = ?'); args.push(q.campaign_id); }
    return this.queryWorkLogs(`WHERE ${where.join(' AND ')} ORDER BY w.worked_on DESC, w.created_at DESC`, ...args);
  }

  getWorkLog(id: string): WorkLog {
    const log = this.queryWorkLogs('WHERE w.id = ?', id)[0];
    if (!log) throw notFound('Work log', id);
    return log;
  }

  /** Work logs with their task's current title. */
  private queryWorkLogs(clause: string, ...args: unknown[]): WorkLog[] {
    return this.all(
      `SELECT w.*, t.title AS task_title FROM work_logs w LEFT JOIN tasks t ON t.id = w.task_id ${clause}`,
      ...args,
    ) as WorkLog[];
  }

  /** Logging work is progress: it touches the campaign's front. */
  createWorkLog(input: S['WorkLogCreate'], ctx: WriteCtx): Created<WorkLog> {
    return transaction(this.db, () => {
      if (input.id && this.row('work_logs', input.id)) {
        return { entity: this.getWorkLog(input.id), created: false };
      }
      this.assertExists('campaigns', input.campaign_id, 'campaign_id');
      const workedOn = input.worked_on ?? this.today();
      this.assertNotFuture(workedOn);
      const id = input.id ?? ulid();
      const now = this.now();
      this.run(
        `INSERT INTO work_logs (id, campaign_id, worked_on, minutes, note, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        id, input.campaign_id, workedOn, input.minutes ?? null, input.note ?? null, now, now,
      );
      const entity = this.getWorkLog(id);
      const frontId = this.frontOfCampaign(input.campaign_id);
      this.appendEvent(ctx, 'work_log', id, 'created', frontId, input.campaign_id, entity);
      this.touchFront(frontId);
      return { entity, created: true };
    });
  }

  updateWorkLog(id: string, patch: S['WorkLogPatch'], ctx: WriteCtx): WorkLog {
    return transaction(this.db, () => {
      const current = this.row('work_logs', id);
      if (!current) throw notFound('Work log', id);
      this.assertVersion(patch.version, current, () => this.getWorkLog(id));
      if (patch.campaign_id !== undefined) this.assertExists('campaigns', patch.campaign_id, 'campaign_id');
      if (patch.worked_on !== undefined) this.assertNotFuture(patch.worked_on);

      const changes = diff(current, patch, WORK_LOG_FIELDS);
      const deleting = patch.deleted === true && current.deleted_at === null;
      const restoring = patch.deleted === false && current.deleted_at !== null;
      if (deleting) changes.deleted_at = [null, this.now()];
      if (restoring) changes.deleted_at = [current.deleted_at, null];
      if (Object.keys(changes).length === 0) return this.getWorkLog(id);

      this.writeChanges('work_logs', id, patch.version, changes);
      const campaignId = (patch.campaign_id ?? current.campaign_id) as string;
      this.appendEvent(ctx, 'work_log', id, deleting ? 'deleted' : 'updated',
        this.frontOfCampaign(campaignId), campaignId, changes);
      return this.getWorkLog(id);
    });
  }

  // ----------------------------------------------------------------- timer

  /** The running timer: a work log with started_at set and no ended_at. */
  getTimer(): Timer | null {
    const row = this.get(
      `SELECT w.*, t.title AS task_title, c.name AS _campaign_name, c.front_id AS _front_id
       FROM work_logs w JOIN campaigns c ON c.id = w.campaign_id LEFT JOIN tasks t ON t.id = w.task_id
       WHERE w.started_at IS NOT NULL AND w.ended_at IS NULL AND w.deleted_at IS NULL
       ORDER BY w.started_at DESC LIMIT 1`,
    );
    if (!row) return null;
    const { _campaign_name, _front_id, ...log } = row;
    return { log: log as WorkLog, campaign_name: _campaign_name as string, front_id: _front_id as string };
  }

  /**
   * Starts a timer on a task (logged against its campaign) or on a whole campaign.
   * One runs at a time: a running one is stopped first.
   */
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
        `INSERT INTO work_logs (id, campaign_id, task_id, worked_on, started_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        id, campaignId, taskId, this.today(), now, now, now,
      );
      const frontId = this.frontOfCampaign(campaignId);
      this.appendEvent(ctx, 'work_log', id, 'created', frontId, campaignId, this.getWorkLog(id));
      this.touchFront(frontId);
      return { running: this.getTimer()!, stopped };
    });
  }

  stopTimer(ctx: WriteCtx): { stopped: WorkLog | null } {
    return transaction(this.db, () => ({ stopped: this.stopRunning(ctx) }));
  }

  /** Ends the running timer's log: ended_at = now, minutes = time elapsed (1 min to 24 h). */
  private stopRunning(ctx: WriteCtx): WorkLog | null {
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

  /**
   * Turns patch.deleted into a deleted_at change. Returns what happens:
   * 'delete', 'restore', or null (no change).
   */
  /** The batch of an item's latest delete, to restore what went with it. */
  private deleteBatchOf(id: string): string | null {
    return (this.get(
      `SELECT batch_id FROM events WHERE entity_id = ? AND action = 'deleted' ORDER BY seq DESC LIMIT 1`, id,
    )?.batch_id as string | null) ?? null;
  }

  private deleteChange(current: Row, deleted: boolean | undefined, changes: Changes): 'delete' | 'restore' | null {
    if (deleted === true && current.deleted_at === null) {
      changes.deleted_at = [null, this.now()];
      return 'delete';
    }
    if (deleted === false && current.deleted_at !== null) {
      changes.deleted_at = [current.deleted_at, null];
      return 'restore';
    }
    return null;
  }

  /**
   * Deletes or restores what belongs to an item, in the same batch as the item.
   * On restore, only what was deleted in the item's own delete batch comes back,
   * so things deleted on their own stay deleted.
   */
  private cascade(
    table: 'tasks' | 'work_logs', type: 'task' | 'work_log', where: string, args: unknown[],
    stamp: [unknown, unknown], ctx: WriteCtx, restoreBatch?: string | null,
  ): void {
    const [from, to] = stamp;
    const rows = from === null
      ? this.all(`SELECT id, version, campaign_id, deleted_at FROM ${table} WHERE ${where} AND deleted_at IS NULL`, ...args)
      : this.all(
        `SELECT id, version, campaign_id, deleted_at FROM ${table} WHERE ${where} AND deleted_at IS NOT NULL
         AND id IN (SELECT entity_id FROM events WHERE batch_id = ? AND action = 'deleted' AND entity_type = ?)`,
        ...args, restoreBatch ?? '', type,
      );
    for (const r of rows) {
      const change: Changes = { deleted_at: [r.deleted_at, to] };
      this.writeChanges(table, r.id as string, r.version as number, change);
      const campaignId = (r.campaign_id as string | null) ?? null;
      this.appendEvent(ctx, type, r.id as string, to === null ? 'updated' : 'deleted',
        this.frontOfCampaign(campaignId), campaignId, change);
    }
  }

  private assertNotFuture(date: string): void {
    if (date > this.today()) throw badRequest(`worked_on: ${date} is in the future`);
  }

  // ----------------------------------------------------------------- views

  board(q: Query<'getBoard'> = {}) {
    const statuses = q.include_done ? `('todo', 'started', 'done')` : OPEN_TASK;
    const inbox = this.all(
      `SELECT * FROM tasks WHERE deleted_at IS NULL AND campaign_id IS NULL AND status IN ${statuses}
       ORDER BY position, created_at`,
    ).map(toTask);
    const campaigns = this.listCampaigns({ status: 'active' });
    const tasks = this.all(
      `SELECT t.* FROM tasks t JOIN campaigns c ON c.id = t.campaign_id
       WHERE t.deleted_at IS NULL AND c.status = 'active' AND t.status IN ${statuses}
       ORDER BY t.position, t.created_at`,
    ).map(toTask);
    const byCampaign = groupBy(tasks, (t) => t.campaign_id!);
    return {
      last_seq: this.lastSeq(),
      inbox,
      campaigns: campaigns.map((c) => ({ ...c, tasks: byCampaign.get(c.id) ?? [] })),
    };
  }

  slipstream(q: Query<'getSlipstream'> = {}) {
    const today = this.today();
    const from = q.from ?? addDays(today, -30);
    const to = q.to ?? addDays(today, 30);
    if (from > to) throw badRequest('`from` must not be after `to`');

    const start = iso(startOfLocalDay(from, this.timezone));
    const end = iso(startOfLocalDay(addDays(to, 1), this.timezone));
    const front = q.front_id ? 'AND front_id = ?' : '';
    const frontArgs = q.front_id ? [q.front_id] : [];

    type Keyed = { key: string; item: SlipstreamItem };
    const items: Keyed[] = [];

    const events = this.queryEvents(
      `SELECT * FROM events WHERE at >= ? AND at < ? ${front} ORDER BY seq`, start, end, ...frontArgs,
    );
    const names = this.entityNames(events);
    const deleted = this.deletedIds(events);
    for (const event of events) {
      if (deleted.has(event.entity_id)) continue // deleted things vanish from the timeline
      const entity_name = names.get(event.entity_id) ?? '';
      items.push({ key: event.at, item: { kind: 'event', at: event.at, event, entity_name } });
    }

    const dayKey = (date: string) => iso(startOfLocalDay(date, this.timezone));
    const scheduled = this.all(
      `SELECT t.*, c.front_id AS _front_id FROM tasks t LEFT JOIN campaigns c ON c.id = t.campaign_id
       WHERE t.deleted_at IS NULL AND t.status IN ${OPEN_TASK} AND t.scheduled_on BETWEEN ? AND ?
       ${q.front_id ? 'AND c.front_id = ?' : ''}
       ORDER BY t.scheduled_on, t.position`,
      from, to, ...frontArgs,
    );
    for (const { _front_id, ...task } of scheduled) {
      const on = task.scheduled_on as string;
      items.push({
        key: dayKey(on),
        item: { kind: 'scheduled_task', on, task: toTask(task), front_id: (_front_id as string) ?? null },
      });
    }

    const due = this.hydrateCampaigns(this.all(
      `SELECT * FROM campaigns WHERE deleted_at IS NULL AND status NOT IN ('done', 'dropped') AND due_on BETWEEN ? AND ?
       ${front} ORDER BY due_on, position`,
      from, to, ...frontArgs,
    ));
    for (const campaign of due) {
      items.push({ key: dayKey(campaign.due_on!), item: { kind: 'campaign_due', on: campaign.due_on!, campaign } });
    }

    const logs = this.all(
      `SELECT w.*, t.title AS task_title, c.name AS _campaign_name, c.front_id AS _front_id
       FROM work_logs w JOIN campaigns c ON c.id = w.campaign_id LEFT JOIN tasks t ON t.id = w.task_id
       WHERE w.deleted_at IS NULL AND c.deleted_at IS NULL AND w.worked_on BETWEEN ? AND ?
       ${q.front_id ? 'AND c.front_id = ?' : ''}
       ORDER BY w.worked_on, w.created_at`,
      from, to, ...frontArgs,
    );
    for (const { _campaign_name, _front_id, ...log } of logs) {
      const on = log.worked_on as string;
      items.push({
        key: dayKey(on),
        item: {
          kind: 'work_log', on, work_log: log as WorkLog,
          campaign_name: _campaign_name as string, front_id: (_front_id as string) ?? null,
        },
      });
    }

    // Stable sort keeps seq order among events with the same timestamp.
    items.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    return { last_seq: this.lastSeq(), now: this.now(), today, items: items.map((i) => i.item) };
  }

  listEvents(q: Query<'listEvents'> = {}): Event[] {
    const where: string[] = [];
    const args: unknown[] = [];
    if (q.after !== undefined) { where.push('seq > ?'); args.push(q.after); }
    if (q.from) { where.push('at >= ?'); args.push(new Date(q.from).toISOString()); }
    if (q.to) { where.push('at <= ?'); args.push(new Date(q.to).toISOString()); }
    if (q.front_id) { where.push('front_id = ?'); args.push(q.front_id); }
    if (q.campaign_id) { where.push('campaign_id = ?'); args.push(q.campaign_id); }
    if (q.entity_id) { where.push('entity_id = ?'); args.push(q.entity_id); }
    args.push(q.limit ?? 200);
    return this.queryEvents(
      `SELECT * FROM events ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY seq LIMIT ?`,
      ...args,
    );
  }

  lastSeq(): number {
    return (this.get('SELECT COALESCE(MAX(seq), 0) s FROM events')!.s as number);
  }

  // --------------------------------------------------------------- helpers

  private all(sql: string, ...args: unknown[]): Row[] {
    return this.db.prepare(sql).all(...(args as never[])).map((r) => ({ ...r }));
  }

  private get(sql: string, ...args: unknown[]): Row | undefined {
    const r = this.db.prepare(sql).get(...(args as never[]));
    return r ? { ...r } : undefined;
  }

  private run(sql: string, ...args: unknown[]): void {
    this.db.prepare(sql).run(...(args as never[]));
  }

  private row(table: Table, id: string): Row | undefined {
    return this.get(`SELECT * FROM ${table} WHERE id = ?`, id);
  }

  private assertExists(table: 'fronts' | 'campaigns', id: string, field: string): void {
    const row = this.row(table, id);
    if (!row || (table === 'campaigns' && row.deleted_at !== null)) throw badRequest(`${field}: ${id} does not exist`);
  }

  private assertSlugFree(slug: string): void {
    if (this.get('SELECT 1 FROM fronts WHERE slug = ?', slug)) {
      throw new ApiError('conflict', `slug "${slug}" is already taken`);
    }
  }

  private assertVersion(sent: number, current: Row, load: () => unknown): void {
    if (sent !== current.version) {
      throw new ApiError('version_conflict',
        `version ${sent} is stale; current version is ${current.version}`, { current: load() });
    }
  }

  private nextColor(): string {
    const n = this.get('SELECT COUNT(*) n FROM fronts')!.n as number;
    return FRONT_PALETTE[n % FRONT_PALETTE.length];
  }

  private nextPosition(sql: string, ...args: unknown[]): number {
    const p = this.get(sql, ...args)?.p as number | null | undefined;
    return p == null ? 1 : Math.floor(p) + 1;
  }

  private nextTaskPosition(campaignId: string | null): number {
    return campaignId
      ? this.nextPosition('SELECT MAX(position) p FROM tasks WHERE campaign_id = ?', campaignId)
      : this.nextPosition('SELECT MAX(position) p FROM tasks WHERE campaign_id IS NULL');
  }

  private writeChanges(table: Table, id: string, version: number, changes: Changes): void {
    const fields = Object.keys(changes);
    // No column changes is valid (e.g. only campaign tags changed): still bump version and updated_at.
    const sets = fields.map((f) => `${f} = ?, `).join('');
    const result = this.db.prepare(
      `UPDATE ${table} SET ${sets}version = version + 1, updated_at = ? WHERE id = ? AND version = ?`,
    ).run(...(fields.map((f) => toColumn(changes[f][1])) as never[]), this.now(), id, version);
    // Can't happen inside an IMMEDIATE transaction, but never write silently on a race.
    if (result.changes !== 1) throw new ApiError('version_conflict', `${table} ${id} changed concurrently`);
  }

  private appendEvent(
    ctx: WriteCtx, entityType: EntityType, entityId: string, action: EventAction,
    frontId: string | null, campaignId: string | null, data: unknown,
  ): void {
    this.run(
      `INSERT INTO events (id, at, source, batch_id, entity_type, entity_id, action, front_id, campaign_id, data)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ulid(), this.now(), ctx.source, ctx.batchId ?? null, entityType, entityId, action,
      frontId, campaignId, JSON.stringify(data),
    );
  }

  /** Records progress in a front. Not an edit of the front, so its version is unchanged. */
  private touchFront(frontId: string | null): void {
    if (frontId) this.run('UPDATE fronts SET last_touched_at = ? WHERE id = ?', this.now(), frontId);
  }

  private frontOfCampaign(campaignId: string | null): string | null {
    if (!campaignId) return null;
    return (this.get('SELECT front_id FROM campaigns WHERE id = ?', campaignId)?.front_id as string) ?? null;
  }

  private tagsOf(campaignId: string): string[] {
    return this.all('SELECT front_id FROM campaign_fronts WHERE campaign_id = ? ORDER BY front_id', campaignId)
      .map((r) => r.front_id as string);
  }

  /** Tags are secondary fronts: existing, unique, sorted, and never the primary front. */
  private normalizeTags(tags: string[], primary: string): string[] {
    const out = [...new Set(tags)].filter((t) => t !== primary).sort();
    for (const t of out) this.assertExists('fronts', t, 'tag_front_ids');
    return out;
  }

  private setTags(campaignId: string, tags: string[]): void {
    this.run('DELETE FROM campaign_fronts WHERE campaign_id = ?', campaignId);
    for (const t of tags) {
      this.run('INSERT INTO campaign_fronts (campaign_id, front_id) VALUES (?, ?)', campaignId, t);
    }
  }

  private hydrateFronts(rows: Row[]): Front[] {
    const counts = new Map<string, Front['campaign_counts']>();
    for (const r of this.all('SELECT front_id, status, COUNT(*) n FROM campaigns WHERE deleted_at IS NULL GROUP BY front_id, status')) {
      const id = r.front_id as string;
      if (!counts.has(id)) counts.set(id, { active: 0, next: 0, someday: 0, done: 0, dropped: 0 });
      counts.get(id)![r.status as keyof Front['campaign_counts']] = r.n as number;
    }
    return rows.map((r) => ({
      ...(r as Omit<Front, 'campaign_counts'>),
      campaign_counts: counts.get(r.id as string) ?? { active: 0, next: 0, someday: 0, done: 0, dropped: 0 },
    }));
  }

  private hydrateCampaigns(rows: Row[]): Campaign[] {
    const tags = groupBy(
      this.all('SELECT campaign_id, front_id FROM campaign_fronts ORDER BY front_id'),
      (r) => r.campaign_id as string,
    );
    return rows.map((r) => ({
      ...(r as Omit<Campaign, 'tag_front_ids'>),
      tag_front_ids: (tags.get(r.id as string) ?? []).map((t) => t.front_id as string),
    }));
  }

  /** Current names of the entities these events are about. */
  /** Which of these events' entities are deleted. */
  private deletedIds(events: Event[]): Set<string> {
    const out = new Set<string>();
    const ids = [...new Set(events.map((e) => e.entity_id))];
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      const marks = chunk.map(() => '?').join(', ');
      for (const r of this.all(
        `SELECT id FROM tasks WHERE deleted_at IS NOT NULL AND id IN (${marks})
         UNION ALL SELECT id FROM campaigns WHERE deleted_at IS NOT NULL AND id IN (${marks})
         UNION ALL SELECT id FROM work_logs WHERE deleted_at IS NOT NULL AND id IN (${marks})
         UNION ALL SELECT id FROM campaign_groups WHERE deleted_at IS NOT NULL AND id IN (${marks})`,
        ...chunk, ...chunk, ...chunk, ...chunk,
      )) out.add(r.id as string);
    }
    return out;
  }

  private entityNames(events: Event[]): Map<string, string> {
    const names = new Map<string, string>();
    const ids = [...new Set(events.map((e) => e.entity_id))];
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      const marks = chunk.map(() => '?').join(', ');
      for (const r of this.all(
        `SELECT id, title AS name FROM tasks WHERE id IN (${marks})
         UNION ALL SELECT id, name FROM campaigns WHERE id IN (${marks})
         UNION ALL SELECT id, name FROM fronts WHERE id IN (${marks})
         UNION ALL SELECT id, name FROM campaign_groups WHERE id IN (${marks})
         UNION ALL SELECT w.id, c.name FROM work_logs w JOIN campaigns c ON c.id = w.campaign_id WHERE w.id IN (${marks})`,
        ...chunk, ...chunk, ...chunk, ...chunk, ...chunk,
      )) names.set(r.id as string, r.name as string);
    }
    return names;
  }

  private queryEvents(sql: string, ...args: unknown[]): Event[] {
    return this.all(sql, ...args).map((r) => ({ ...(r as Event), data: JSON.parse(r.data as string) }));
  }
}

// ------------------------------------------------------------------ pure helpers

/** Task rows store the checklist as JSON text. */
function toTask(row: Row): Task {
  return { ...(row as Task), checklist: JSON.parse(row.checklist as string) };
}

/** Arrays and objects are stored as JSON text. */
function toColumn(value: unknown): unknown {
  return value !== null && typeof value === 'object' ? JSON.stringify(value) : value;
}

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  return typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b);
}

function ticked(checklist: unknown): number {
  return (checklist as Task['checklist']).filter((i) => i.done).length;
}

function diff(current: Row, patch: Record<string, unknown>, fields: readonly string[]): Changes {
  const changes: Changes = {};
  for (const f of fields) {
    if (patch[f] !== undefined && !same(patch[f], current[f])) changes[f] = [current[f], patch[f]];
  }
  return changes;
}

function actionFor(changes: Changes, moveField: string | null): EventAction {
  if ('status' in changes) return 'status_changed';
  if (moveField && moveField in changes) return 'moved';
  if (Object.keys(changes).every((k) => k === 'position')) return 'reordered';
  return 'updated';
}

function stamp(changes: Changes, current: Row, field: string, value: unknown): void {
  if (current[field] !== value) changes[field] = [current[field], value];
}

function taskStatusStamps(current: Row, status: Task['status'], now: string): Changes {
  const c: Changes = {};
  if (status === 'todo') { stamp(c, current, 'started_at', null); stamp(c, current, 'completed_at', null); }
  if (status === 'started') { stamp(c, current, 'started_at', current.started_at ?? now); stamp(c, current, 'completed_at', null); }
  if (status === 'done') { stamp(c, current, 'started_at', current.started_at ?? now); stamp(c, current, 'completed_at', now); }
  if (status === 'dropped') stamp(c, current, 'completed_at', null);
  return c;
}

function campaignStatusStamps(current: Row, status: Campaign['status'], now: string): Changes {
  const c: Changes = {};
  if (status === 'active' || status === 'done') stamp(c, current, 'started_at', current.started_at ?? now);
  stamp(c, current, 'completed_at', status === 'done' ? now : null);
  return c;
}

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(it);
  }
  return m;
}
