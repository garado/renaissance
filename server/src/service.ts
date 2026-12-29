import type { components, operations } from './api-types.ts';
import { type Db, transaction } from './db.ts';
import { ApiError, badRequest, notFound } from './errors.ts';
import { type Clock, addDays, iso, isValidTimeZone, localDate, localTime, startOfLocalDay, systemClock } from './time.ts';
import { backupDirProblem, backupTo } from './backup.ts';
import { createClient, rotateClientToken } from './auth.ts';
import { ulid } from './ulid.ts';
import type { CalDavConfig } from './caldav.ts';
import { campaignNeedsAction, deferredUntil, effectiveDue, effectivePriority, isLive, taskNeedsAction, type CampaignLike } from './rules.ts';
import { addInterval, atPrecision, daysBetween, parseRepeat, period, shiftFuzzy, wakeOn } from './fuzzy.ts';

type S = components['schemas'];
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
type EntityType = S['EntityType'];
type EventAction = S['EventAction'];

type Query<Op extends keyof operations> = NonNullable<operations[Op]['parameters']['query']>;

export interface WriteCtx {
  source: string;
  batchId?: string | null;
}

export interface Created<T> {
  entity: T;
  created: boolean;
}

type Row = Record<string, unknown>;
type Table = 'fronts' | 'campaigns' | 'campaign_groups' | 'tasks' | 'work_logs' | 'habits' | 'counters';
type Changes = Record<string, [unknown, unknown]>;

const FRONT_FIELDS = ['slug', 'name', 'description', 'status', 'color', 'position'] as const;
const CAMPAIGN_FIELDS = ['front_id', 'group_id', 'kind', 'name', 'description', 'status', 'priority', 'due_on', 'scheduled_on', 'position', 'tasks_inherit_priority', 'tasks_inherit_dates'] as const;
const TASK_FIELDS = ['campaign_id', 'title', 'notes', 'checklist', 'status', 'priority', 'scheduled_on', 'due_on', 'repeat', 'repeat_from', 'position', 'sensitive', 'priority_inherit'] as const;
const WORK_LOG_FIELDS = ['campaign_id', 'worked_on', 'minutes', 'note', 'counter_id', 'amount', 'sensitive'] as const;
const COUNTER_FIELDS = ['name', 'measure', 'target', 'period', 'window_days', 'position'] as const;
const GROUP_FIELDS = ['name', 'position'] as const;
const HABIT_FIELDS = ['campaign_id', 'name', 'per_week', 'status', 'position'] as const;

const OPEN_TASK = `('todo', 'started')`;

export const FRONT_PALETTE = [
  '#e06c75', '#e5a04b', '#d8c25a', '#7fb87f', '#5fb3b3', '#6f9fd8', '#a689d9', '#d97fb3',
] as const;

export class Service {
  readonly db: Db;
  timezone: string;
  readonly clock: Clock;

  readonly #caldavDefault: CalDavConfig | null;

  constructor(db: Db, opts: { timezone: string; clock?: Clock; caldav?: CalDavConfig | null }) {
    this.db = db;
    this.#caldavDefault = opts.caldav ?? null;
    this.clock = opts.clock ?? systemClock;
    this.timezone = opts.timezone;
    this.timezone = this.setting('timezone', opts.timezone);
  }

  now(): string {
    return iso(this.clock.now());
  }

  today(): string {
    return localDate(this.clock.now(), this.timezone);
  }

  getSettings(): Settings {
    return {
      timezone: this.timezone,
      backup_dir: this.setting<string | null>('backup_dir', null),
      backup_keep: this.setting('backup_keep', 14),
      backup_time: this.setting('backup_time', '03:00'),
      backup_last_at: this.setting<string | null>('backup_last_at', null),
      backup_last_file: this.setting<string | null>('backup_last_file', null),
      backup_last_error: this.setting<string | null>('backup_last_error', null),
      caldav_url: this.setting<string | null>('caldav_url', this.#caldavDefault?.url ?? null),
      caldav_user: this.setting<string | null>('caldav_user', this.#caldavDefault?.user ?? null),
      caldav_password_set: Boolean(this.setting<string | null>('caldav_password', this.#caldavDefault?.password ?? null)),
    };
  }

  // settings win over the env
  caldavConfig(): CalDavConfig | null {
    const url = this.setting<string | null>('caldav_url', this.#caldavDefault?.url ?? null);
    if (!url) return null;
    return {
      url,
      user: this.setting<string | null>('caldav_user', this.#caldavDefault?.user ?? null) ?? undefined,
      password: this.setting<string | null>('caldav_password', this.#caldavDefault?.password ?? null) ?? undefined,
    };
  }

  async updateSettings(patch: S['SettingsPatch']): Promise<Settings> {
    if (patch.timezone !== undefined && !isValidTimeZone(patch.timezone)) throw badRequest(`timezone: ${patch.timezone} is not a time zone`);
    if (patch.caldav_url && !/^https?:\/\/[^/\s]+/.test(patch.caldav_url)) throw badRequest('caldav_url: must start with http:// or https://');
    if (patch.backup_dir) {
      const problem = await backupDirProblem(patch.backup_dir);
      if (problem) throw badRequest(`backup_dir: ${patch.backup_dir} ${problem}`);
    }
    transaction(this.db, () => {
      for (const key of ['timezone', 'backup_dir', 'backup_keep', 'backup_time', 'caldav_url', 'caldav_user', 'caldav_password'] as const) {
        if (patch[key] !== undefined) this.putSetting(key, patch[key]);
      }
    });
    if (patch.timezone !== undefined) this.timezone = patch.timezone;
    return this.getSettings();
  }

  #backingUp = false;

  async runBackup(): Promise<Settings> {
    const { backup_dir: dir, backup_keep: keep } = this.getSettings();
    if (!dir) throw badRequest('Set a backup folder first');
    if (this.#backingUp) throw badRequest('A backup is already running');
    this.#backingUp = true;
    const now = this.clock.now();
    const stamp = `${localDate(now, this.timezone)}-${localTime(now, this.timezone).replaceAll(':', '')}`;
    let file: string | null = null;
    let error: string | null = null;
    try {
      file = await backupTo(this.db, dir, keep, stamp);
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    } finally {
      this.#backingUp = false;
    }
    transaction(this.db, () => {
      this.putSetting('backup_last_at', iso(now));
      this.putSetting('backup_last_error', error);
      if (file) this.putSetting('backup_last_file', file);
    });
    return this.getSettings();
  }

  /** a backup folder is set, it's past backup_time, and nothing ran yet today */
  backupDue(): boolean {
    if (this.#backingUp) return false;
    const s = this.getSettings();
    if (!s.backup_dir) return false;
    const now = this.clock.now();
    if (localTime(now, this.timezone).slice(0, 5) < s.backup_time) return false;
    return !s.backup_last_at || localDate(new Date(s.backup_last_at), this.timezone) < localDate(now, this.timezone);
  }

  listClients(currentId: string): Client[] {
    return this.all('SELECT id, name, created_at, revoked_at FROM clients ORDER BY created_at')
      .map((r) => ({ ...(r as Omit<Client, 'current'>), current: r.id === currentId }));
  }

  createClient(name: string, currentId: string): { client: Client; token: string } {
    if (this.get('SELECT 1 FROM clients WHERE name = ?', name)) throw badRequest(`name: a client named ${name} already exists`);
    const { client, token } = createClient(this.db, name);
    return { client: this.clientById(client.id, currentId), token };
  }

  updateClient(id: string, revoked: boolean, currentId: string): Client {
    this.clientById(id, currentId);
    if (revoked && id === currentId) throw badRequest("You can't revoke the client you're using. Sign out instead.");
    this.run(`UPDATE clients SET revoked_at = ${revoked ? 'COALESCE(revoked_at, ?)' : 'NULL'} WHERE id = ?`, ...(revoked ? [this.now(), id] : [id]));
    return this.clientById(id, currentId);
  }

  rotateClientToken(id: string, currentId: string): { client: Client; token: string } {
    const token = rotateClientToken(this.db, this.clientById(id, currentId).name);
    return { client: this.clientById(id, currentId), token };
  }

  private clientById(id: string, currentId: string): Client {
    const client = this.listClients(currentId).find((c) => c.id === id);
    if (!client) throw notFound('Client', id);
    return client;
  }

  private setting<T>(key: string, fallback: T): T {
    const row = this.get('SELECT value FROM settings WHERE key = ?', key);
    return row ? (JSON.parse(row.value as string) as T) : fallback;
  }

  private putSetting(key: string, value: unknown): void {
    this.run(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      key, JSON.stringify(value),
    );
  }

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
      assertDates(input);
      this.assertExists('fronts', input.front_id, 'front_id');
      if (input.group_id) this.assertGroup(input.group_id, input.front_id);
      const tags = this.normalizeTags(input.tag_front_ids ?? [], input.front_id);
      const id = input.id ?? ulid();
      const now = this.now();
      const status = input.status ?? 'next';
      const kind = input.kind ?? 'project';
      assertKindStatus(kind, status);
      this.run(
        `INSERT INTO campaigns (id, front_id, group_id, kind, name, description, status, priority, due_on, scheduled_on, position,
           started_at, completed_at, created_at, updated_at, tasks_inherit_priority, tasks_inherit_dates)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, input.front_id, input.group_id ?? null, kind, input.name, input.description ?? null, status, input.priority ?? null, input.due_on ?? null, input.scheduled_on ?? null,
        input.position ?? this.nextPosition('SELECT MAX(position) p FROM campaigns WHERE front_id = ?', input.front_id),
        status === 'active' || status === 'done' ? now : null,
        status === 'done' ? now : null,
        now, now, input.tasks_inherit_priority ? 1 : 0, input.tasks_inherit_dates ? 1 : 0,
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
      const raw = this.row('campaigns', id);
      if (!raw) throw notFound('Campaign', id);
      const current: Row = { ...raw, tasks_inherit_priority: raw.tasks_inherit_priority === 1, tasks_inherit_dates: raw.tasks_inherit_dates === 1 };
      this.assertVersion(patch.version, current, () => this.getCampaign(id));
      assertDates(patch);
      if (patch.front_id !== undefined) this.assertExists('fronts', patch.front_id, 'front_id');

      const changes = diff(current, patch, CAMPAIGN_FIELDS);
      assertKindStatus((patch.kind ?? current.kind) as Campaign['kind'], (patch.status ?? current.status) as Campaign['status']);
      const frontId = (patch.front_id ?? current.front_id) as string;
      if ('front_id' in changes && patch.position === undefined) {
        changes.position = [current.position, this.nextPosition(
          'SELECT MAX(position) p FROM campaigns WHERE front_id = ?', frontId)];
      }
      // changing front clears the group unless one is given
      if ('front_id' in changes && patch.group_id === undefined && current.group_id !== null) {
        changes.group_id = [current.group_id, null];
      }
      const groupId = (changes.group_id ? changes.group_id[1] : current.group_id) as string | null;
      if (groupId && ('group_id' in changes || 'front_id' in changes)) this.assertGroup(groupId, frontId);
      const del = this.deleteChange(current, patch.deleted, changes);
      if ('status' in changes) {
        Object.assign(changes, campaignStatusStamps(current, patch.status!, this.now()));
      }
      if (patch.completed_on !== undefined) {
        this.backdateCompletion(changes, current, (patch.status ?? current.status) as string, patch.completed_on);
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
      if (del) {
        const restoreBatch = del === 'restore' ? this.deleteBatchOf(id) : null;
        this.cascade('tasks', 'task', 'campaign_id = ?', [id], changes.deleted_at, batch, restoreBatch);
        this.cascade('work_logs', 'work_log', 'campaign_id = ?', [id], changes.deleted_at, batch, restoreBatch);
        this.cascade('habits', 'habit', 'campaign_id = ?', [id], changes.deleted_at, batch, restoreBatch);
        this.cascade('counters', 'counter', 'campaign_id = ?', [id], changes.deleted_at, batch, restoreBatch);
      }
      if ('status' in changes) this.touchFront(frontId);
      return this.getCampaign(id);
    });
  }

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

  private assertGroup(groupId: string, frontId: string): void {
    const g = this.row('campaign_groups', groupId);
    if (!g || g.deleted_at !== null) throw badRequest(`group_id:  does not exist`);
    if (g.front_id !== frontId) throw badRequest(`group_id:  belongs to another front`);
  }

  private assertGroupNameFree(frontId: string, name: string, exceptId: string | null): void {
    if (this.get(
      'SELECT 1 FROM campaign_groups WHERE front_id = ? AND deleted_at IS NULL AND lower(name) = lower(?) AND id IS NOT ?',
      frontId, name, exceptId,
    )) throw new ApiError('conflict', `a group named "" already exists in this front`);
  }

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
      this.run(
        `INSERT INTO tasks (id, campaign_id, title, notes, checklist, status, priority, scheduled_on, due_on, repeat, repeat_from, position,
           started_at, completed_at, created_at, updated_at, sensitive, priority_inherit)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, campaignId, input.title, input.notes ?? null, JSON.stringify(input.checklist ?? []), status, input.priority ?? null,
        input.scheduled_on ?? null, input.due_on ?? null, input.repeat ?? null, input.repeat_from ?? 'due',
        input.position ?? this.nextTaskPosition(campaignId),
        status === 'started' || status === 'done' ? now : null,
        status === 'done' ? now : null,
        now, now, input.sensitive ? 1 : 0, input.priority_inherit ? 1 : 0,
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

      const changes = diff(current, patch, TASK_FIELDS);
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
        this.cascade('work_logs', 'work_log', 'task_id = ?', [id], changes.deleted_at, batch, restoreBatch);
      }
      const progressed = ('status' in changes && (patch.status === 'started' || patch.status === 'done'))
        || ('checklist' in changes && ticked(changes.checklist[1]) > ticked(changes.checklist[0]));
      if (progressed) this.touchFront(frontId);
      return this.getTask(id);
    });
  }

  // derived fields every task carries, from its campaign's settings
  private withRules(tasks: Task[]): Task[] {
    const ids = [...new Set(tasks.map((t) => t.campaign_id).filter((id): id is string => id !== null))];
    const campaigns = new Map<string, CampaignLike>();
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      for (const r of this.all(`SELECT * FROM campaigns WHERE id IN (${chunk.map(() => '?').join(', ')})`, ...chunk)) {
        campaigns.set(r.id as string, campaignLike(r));
      }
    }
    const today = this.today();
    return tasks.map((t) => {
      const c = t.campaign_id ? campaigns.get(t.campaign_id) ?? null : null;
      return {
        ...t,
        effective_priority: effectivePriority(t, c),
        effective_due: effectiveDue(t, c),
        deferred_until: deferredUntil(t, today),
        needs_action: taskNeedsAction(t, c),
      };
    });
  }

  // finished on an earlier day: midday local time that day, or now if it's today
  private backdateCompletion(changes: Changes, current: Row, status: string, day: string): void {
    if (status !== 'done') throw badRequest('completed_on: only for something done');
    if (day > this.today()) throw badRequest(`completed_on: ${day} is in the future`);
    const at = day === this.today() ? this.now() : iso(new Date(startOfLocalDay(day, this.timezone).getTime() + 12 * 3_600_000));
    stamp(changes, current, 'completed_at', at);
  }

  // the next copy of a repeating task, its dates moved on
  private nextRepeat(task: Row, doneOn?: string): Row {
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
    } else {
      // skip periods already gone, so a late tick doesn't leave the next one overdue
      do {
        for (const f of ['scheduled_on', 'due_on'] as const) if (dates[f]) dates[f] = shiftFuzzy(dates[f]!, n, unit);
      } while (period((dates.due_on ?? dates.scheduled_on)!)!.end < today);
    }
    return {
      id: ulid(),
      campaign_id: task.campaign_id,
      title: task.title,
      notes: task.notes,
      checklist: (task.checklist as Task['checklist']).map((i) => ({ text: i.text, done: false, ...(i.sensitive ? { sensitive: true } : {}) })),
      sensitive: task.sensitive,
      priority_inherit: task.priority_inherit,
      priority: task.priority,
      repeat: task.repeat,
      repeat_from: task.repeat_from,
      ...dates,
    };
  }

  private insertRepeat(t: Row, ctx: WriteCtx): void {
    const now = this.now();
    const campaignId = t.campaign_id as string | null;
    this.run(
      `INSERT INTO tasks (id, campaign_id, title, notes, checklist, status, priority, scheduled_on, due_on, repeat, repeat_from, position,
         created_at, updated_at, sensitive, priority_inherit)
       VALUES (?, ?, ?, ?, ?, 'todo', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      t.id, campaignId, t.title, t.notes, JSON.stringify(t.checklist), t.priority, t.scheduled_on, t.due_on, t.repeat, t.repeat_from,
      this.nextTaskPosition(campaignId), now, now, t.sensitive ? 1 : 0, t.priority_inherit ? 1 : 0,
    );
    this.appendEvent(ctx, 'task', t.id as string, 'created', this.frontOfCampaign(campaignId), campaignId, this.getTask(t.id as string));
  }

  // un-ticking a repeating task takes back the copy it made, if nobody touched it
  private dropRepeat(id: string, ctx: WriteCtx): void {
    const t = this.row('tasks', id);
    if (!t || t.deleted_at !== null || t.version !== 1) return;
    const changes: Changes = { deleted_at: [null, this.now()] };
    this.writeChanges('tasks', id, 1, changes);
    const campaignId = t.campaign_id as string | null;
    this.appendEvent(ctx, 'task', id, 'deleted', this.frontOfCampaign(campaignId), campaignId, changes);
  }

  listHabits(q: Query<'listHabits'> = {}): Habit[] {
    const where = ['h.deleted_at IS NULL', 'c.deleted_at IS NULL'];
    const args: unknown[] = [];
    if (q.campaign_id) { where.push('h.campaign_id = ?'); args.push(q.campaign_id); }
    if (q.status) { where.push('h.status = ?'); args.push(q.status); }
    return this.hydrateHabits(this.all(
      `SELECT h.* FROM habits h JOIN campaigns c ON c.id = h.campaign_id WHERE ${where.join(' AND ')}
       ORDER BY h.position, h.created_at`,
      ...args,
    ));
  }

  getHabit(id: string): Habit {
    const row = this.row('habits', id);
    if (!row) throw notFound('Habit', id);
    return this.hydrateHabits([row])[0];
  }

  createHabit(input: S['HabitCreate'], ctx: WriteCtx): Created<Habit> {
    return transaction(this.db, () => {
      if (input.id && this.row('habits', input.id)) {
        return { entity: this.getHabit(input.id), created: false };
      }
      this.assertExists('campaigns', input.campaign_id, 'campaign_id');
      const id = input.id ?? ulid();
      const now = this.now();
      this.run(
        `INSERT INTO habits (id, campaign_id, name, per_week, status, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        id, input.campaign_id, input.name, input.per_week ?? 7, input.status ?? 'active',
        input.position ?? this.nextPosition('SELECT MAX(position) p FROM habits WHERE campaign_id = ?', input.campaign_id),
        now, now,
      );
      const entity = this.getHabit(id);
      this.appendEvent(ctx, 'habit', id, 'created', this.frontOfCampaign(input.campaign_id), input.campaign_id, entity);
      return { entity, created: true };
    });
  }

  updateHabit(id: string, patch: S['HabitPatch'], ctx: WriteCtx): Habit {
    return transaction(this.db, () => {
      const current = this.row('habits', id);
      if (!current) throw notFound('Habit', id);
      this.assertVersion(patch.version, current, () => this.getHabit(id));
      if (patch.campaign_id) this.assertExists('campaigns', patch.campaign_id, 'campaign_id');
      const changes = diff(current, patch, HABIT_FIELDS);
      const del = this.deleteChange(current, patch.deleted, changes);
      if (Object.keys(changes).length === 0) return this.getHabit(id);
      const campaignId = (patch.campaign_id ?? current.campaign_id) as string;
      this.writeChanges('habits', id, patch.version, changes);
      this.appendEvent(ctx, 'habit', id, del === 'delete' ? 'deleted' : actionFor(changes, 'campaign_id'),
        this.frontOfCampaign(campaignId), campaignId, changes);
      return this.getHabit(id);
    });
  }

  checkHabit(id: string, day: string, ctx: WriteCtx): Habit {
    return transaction(this.db, () => {
      const habit = this.liveHabit(id);
      if (day > this.today()) throw badRequest(`day: ${day} is in the future`);
      if (this.markDay(id, day, 0)) {
        const frontId = this.frontOfCampaign(habit.campaign_id as string);
        this.appendEvent(ctx, 'habit', id, 'updated', frontId, habit.campaign_id as string, { checked: day });
        this.touchFront(frontId);
      }
      return this.getHabit(id);
    });
  }

  uncheckHabit(id: string, day: string, ctx: WriteCtx): Habit {
    return this.clearDay(id, day, 0, { unchecked: day }, ctx);
  }

  skipHabit(id: string, day: string, ctx: WriteCtx): Habit {
    return transaction(this.db, () => {
      const habit = this.liveHabit(id);
      if (this.markDay(id, day, 1)) {
        this.appendEvent(ctx, 'habit', id, 'updated', this.frontOfCampaign(habit.campaign_id as string),
          habit.campaign_id as string, { skipped: day });
      }
      return this.getHabit(id);
    });
  }

  unskipHabit(id: string, day: string, ctx: WriteCtx): Habit {
    return this.clearDay(id, day, 1, { unskipped: day }, ctx);
  }

  private markDay(id: string, day: string, skipped: 0 | 1): boolean {
    return this.db.prepare(
      `INSERT INTO habit_checks (habit_id, day, created_at, skipped) VALUES (?, ?, ?, ?)
       ON CONFLICT (habit_id, day) DO UPDATE SET skipped = excluded.skipped, created_at = excluded.created_at
       WHERE skipped != excluded.skipped`,
    ).run(id, day, this.now(), skipped).changes === 1;
  }

  private clearDay(id: string, day: string, skipped: 0 | 1, data: Record<string, string>, ctx: WriteCtx): Habit {
    return transaction(this.db, () => {
      const habit = this.liveHabit(id);
      const result = this.db.prepare('DELETE FROM habit_checks WHERE habit_id = ? AND day = ? AND skipped = ?')
        .run(id, day, skipped);
      if (result.changes === 1) {
        this.appendEvent(ctx, 'habit', id, 'updated', this.frontOfCampaign(habit.campaign_id as string),
          habit.campaign_id as string, data);
      }
      return this.getHabit(id);
    });
  }

  private liveHabit(id: string): Row {
    const habit = this.row('habits', id);
    if (!habit || habit.deleted_at !== null) throw notFound('Habit', id);
    return habit;
  }

  private hydrateHabits(rows: Row[]): Habit[] {
    if (rows.length === 0) return [];
    const since = addDays(this.today(), -55);
    const checks = groupBy(
      this.all(
        `SELECT habit_id, day, skipped FROM habit_checks WHERE day >= ? AND habit_id IN (${rows.map(() => '?').join(', ')})
         ORDER BY day DESC`,
        since, ...rows.map((r) => r.id),
      ),
      (r) => r.habit_id as string,
    );
    return rows.map((r) => {
      const days = checks.get(r.id as string) ?? [];
      return {
        ...(r as Omit<Habit, 'checks' | 'skips'>),
        checks: days.filter((c) => c.skipped === 0).map((c) => c.day as string),
        skips: days.filter((c) => c.skipped === 1).map((c) => c.day as string),
      };
    });
  }

  listCounters(q: Query<'listCounters'> = {}): Counter[] {
    return this.hydrateCounters(q.campaign_id
      ? this.all('SELECT * FROM counters WHERE deleted_at IS NULL AND campaign_id = ? ORDER BY position, created_at', q.campaign_id)
      : this.all(
        `SELECT n.* FROM counters n JOIN campaigns c ON c.id = n.campaign_id
         WHERE n.deleted_at IS NULL AND c.deleted_at IS NULL ORDER BY n.position, n.created_at`,
      ));
  }

  getCounter(id: string): Counter {
    const row = this.row('counters', id);
    if (!row) throw notFound('Counter', id);
    return this.hydrateCounters([row])[0];
  }

  createCounter(input: S['CounterCreate'], ctx: WriteCtx): Created<Counter> {
    return transaction(this.db, () => {
      if (input.id && this.row('counters', input.id)) {
        return { entity: this.getCounter(input.id), created: false };
      }
      this.assertExists('campaigns', input.campaign_id, 'campaign_id');
      const period = input.period ?? 'total';
      const windowDays = counterWindow(period, input.window_days ?? null);
      const id = input.id ?? ulid();
      const now = this.now();
      this.run(
        `INSERT INTO counters (id, campaign_id, name, measure, target, period, window_days, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, input.campaign_id, input.name, input.measure ?? 'count', input.target ?? null, period, windowDays,
        input.position ?? this.nextPosition('SELECT MAX(position) p FROM counters WHERE campaign_id = ?', input.campaign_id),
        now, now,
      );
      const entity = this.getCounter(id);
      this.appendEvent(ctx, 'counter', id, 'created', this.frontOfCampaign(input.campaign_id), input.campaign_id, entity);
      return { entity, created: true };
    });
  }

  updateCounter(id: string, patch: S['CounterPatch'], ctx: WriteCtx): Counter {
    return transaction(this.db, () => {
      const current = this.row('counters', id);
      if (!current) throw notFound('Counter', id);
      this.assertVersion(patch.version, current, () => this.getCounter(id));
      if (patch.period !== undefined || patch.window_days !== undefined) {
        const period = patch.period ?? (current.period as Counter['period']);
        const sent = patch.window_days !== undefined ? patch.window_days : (current.window_days as number | null);
        patch = { ...patch, window_days: counterWindow(period, sent) };
      }
      if (patch.measure === 'time' && current.measure !== 'time'
        && this.get('SELECT 1 FROM work_logs WHERE counter_id = ? AND deleted_at IS NULL', id)) {
        throw badRequest('measure: logs already count toward this counter; make a new time counter instead');
      }
      const changes = diff(current, patch, COUNTER_FIELDS);
      const del = this.deleteChange(current, patch.deleted, changes);
      if (Object.keys(changes).length === 0) return this.getCounter(id);
      this.writeChanges('counters', id, patch.version, changes);
      const campaignId = current.campaign_id as string;
      this.appendEvent(ctx, 'counter', id, del === 'delete' ? 'deleted' : actionFor(changes, null),
        this.frontOfCampaign(campaignId), campaignId, changes);
      return this.getCounter(id);
    });
  }

  // a log counts toward a live counter of its own campaign, with an amount; an amount needs a counter
  private assertCounting(campaignId: string | null, counterId: string | null, amount: number | null): void {
    if (counterId === null) {
      if (amount !== null) throw badRequest('amount: give a counter_id to count toward');
      return;
    }
    const counter = this.row('counters', counterId);
    if (!counter || counter.deleted_at !== null) throw badRequest(`counter_id: ${counterId} does not exist`);
    if (counter.campaign_id !== campaignId) throw badRequest('counter_id: that counter is in another campaign');
    if (counter.measure === 'time') throw badRequest('counter_id: a time counter adds up minutes on its own; leave counter_id empty');
    if (amount === null) throw badRequest('amount: a log that counts needs an amount');
  }

  private hydrateCounters(rows: Row[]): Counter[] {
    if (rows.length === 0) return [];
    const today = this.today();
    const marks = (n: number) => rows.slice(0, n).map(() => '?').join(', ');
    // count counters: amounts of logs that name them; time counters: minutes of every log of their campaign
    const counted = groupBy(
      this.all(
        `SELECT counter_id AS k, worked_on, amount AS v FROM work_logs
         WHERE deleted_at IS NULL AND amount IS NOT NULL AND counter_id IN (${marks(rows.length)})`,
        ...rows.map((r) => r.id),
      ),
      (r) => r.k as string,
    );
    const timed = groupBy(
      this.all(
        `SELECT campaign_id AS k, worked_on, minutes AS v FROM work_logs
         WHERE deleted_at IS NULL AND minutes IS NOT NULL AND campaign_id IN (${marks(rows.length)})`,
        ...rows.map((r) => r.campaign_id),
      ),
      (r) => r.k as string,
    );
    const keyOf = (period: Counter['period'], day: string) =>
      period === 'year' ? day.slice(0, 4) : period === 'month' ? day.slice(0, 7) : period === 'week' ? atPrecision(day, 'week') : '';
    return rows.map((r) => {
      const period = r.period as Counter['period'];
      const logs = (r.measure === 'time' ? timed.get(r.campaign_id as string) : counted.get(r.id as string)) ?? [];
      const totals = new Map<string, number>();
      let progress = 0;
      if (period === 'total') {
        for (const l of logs) progress += l.v as number;
      } else if (period === 'rolling') {
        const since = addDays(today, 1 - (r.window_days as number));
        for (const l of logs) if ((l.worked_on as string) >= since && (l.worked_on as string) <= today) progress += l.v as number;
      } else {
        for (const l of logs) {
          const key = keyOf(period, l.worked_on as string);
          totals.set(key, (totals.get(key) ?? 0) + (l.v as number));
        }
        progress = totals.get(keyOf(period, today)) ?? 0;
      }
      const current = keyOf(period, today);
      const history = [...totals]
        .filter(([k]) => k < current)
        .sort(([a], [b]) => b.localeCompare(a))
        .slice(0, 12)
        .map(([key, total]) => ({ period: key, total }));
      return { ...(r as Omit<Counter, 'progress' | 'history'>), progress, history };
    });
  }

  listWorkLogs(q: Query<'listWorkLogs'> = {}): WorkLog[] {
    const where = ['w.deleted_at IS NULL'];
    const args: unknown[] = [];
    if (q.from) { where.push('w.worked_on >= ?'); args.push(q.from); }
    if (q.to) { where.push('w.worked_on <= ?'); args.push(q.to); }
    if (q.campaign_id) { where.push('w.campaign_id = ?'); args.push(q.campaign_id); }
    if (q.task_id) { where.push('w.task_id = ?'); args.push(q.task_id); }
    return this.queryWorkLogs(`WHERE ${where.join(' AND ')} ORDER BY w.worked_on DESC, w.created_at DESC`, ...args);
  }

  getWorkLog(id: string): WorkLog {
    const log = this.queryWorkLogs('WHERE w.id = ?', id)[0];
    if (!log) throw notFound('Work log', id);
    return log;
  }

  private queryWorkLogs(clause: string, ...args: unknown[]): WorkLog[] {
    return this.withTicked(this.all(
      `SELECT w.*, t.title AS task_title, n.name AS counter_name FROM work_logs w LEFT JOIN tasks t ON t.id = w.task_id
       LEFT JOIN counters n ON n.id = w.counter_id AND n.deleted_at IS NULL ${clause}`,
      ...args,
    ).map(toWorkLog));
  }

  // subtasks newly ticked on a timed log's task between its start and stop (or now), from the event log
  private withTicked(logs: WorkLog[]): WorkLog[] {
    const timed = logs.filter((l) => l.task_id && l.started_at);
    const ids = [...new Set(timed.map((l) => l.task_id as string))];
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
      if (!l.task_id || !l.started_at) return { ...l, ticked: [] };
      const end = l.ended_at ?? now;
      const during = (changes.get(l.task_id) ?? []).filter((c) => c.at >= l.started_at! && c.at <= end);
      if (during.length === 0) return { ...l, ticked: [] };
      const doneBefore = new Set(during[0].before.filter((i) => i.done).map((i) => i.text));
      return { ...l, ticked: during.at(-1)!.after.filter((i) => i.done && !doneBefore.has(i.text)).map((i) => i.text) };
    });
  }

  createWorkLog(input: S['WorkLogCreate'], ctx: WriteCtx): Created<WorkLog> {
    return transaction(this.db, () => {
      if (input.id && this.row('work_logs', input.id)) {
        return { entity: this.getWorkLog(input.id), created: false };
      }
      const campaignId = input.campaign_id ?? null;
      if (campaignId) this.assertExists('campaigns', campaignId, 'campaign_id');
      const taskId = input.task_id ?? null;
      if (taskId) {
        const task = this.row('tasks', taskId);
        if (!task || task.deleted_at !== null) throw badRequest(`task_id: ${taskId} does not exist`);
        if (task.campaign_id !== campaignId) throw badRequest('task_id: that task is in another campaign');
      }
      const workedOn = input.worked_on ?? this.today();
      this.assertNotFuture(workedOn);
      if (!campaignId && input.minutes) throw badRequest('minutes: journal entries have no duration');
      if (!campaignId && !input.note?.trim()) throw badRequest('note: journal entries need one');
      this.assertCounting(campaignId, input.counter_id ?? null, input.amount ?? null);
      const id = input.id ?? ulid();
      const now = this.now();
      this.run(
        `INSERT INTO work_logs (id, campaign_id, task_id, worked_on, minutes, note, counter_id, amount, created_at, updated_at, sensitive)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, campaignId, taskId, workedOn, input.minutes ?? null, input.note ?? null,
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
      const changes = diff(current, patch, WORK_LOG_FIELDS);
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

  private cascade(
    table: 'tasks' | 'work_logs' | 'habits' | 'counters', type: 'task' | 'work_log' | 'habit' | 'counter', where: string, args: unknown[],
    stamp: [unknown, unknown], ctx: WriteCtx, restoreBatch?: string | null,
  ): void {
    // restore only what was deleted in the same batch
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

  board(q: Query<'getBoard'> = {}) {
    const statuses = q.include_done ? `('todo', 'started', 'done')` : OPEN_TASK;
    const inbox = this.withRules(this.all(
      `SELECT * FROM tasks WHERE deleted_at IS NULL AND campaign_id IS NULL AND status IN ${statuses}
       ORDER BY position, created_at`,
    ).map(toTask));
    const campaigns = this.listCampaigns({ status: 'active' });
    const tasks = this.withRules(this.all(
      `SELECT t.* FROM tasks t JOIN campaigns c ON c.id = t.campaign_id
       WHERE t.deleted_at IS NULL AND c.status = 'active' AND t.status IN ${statuses}
       ORDER BY t.position, t.created_at`,
    ).map(toTask));
    const byCampaign = groupBy(tasks, (t) => t.campaign_id!);
    return {
      last_seq: this.lastSeq(),
      inbox,
      campaigns: campaigns.map((c) => ({ ...c, tasks: byCampaign.get(c.id) ?? [] })),
    };
  }

  schedule(q: Query<'getSchedule'> = {}) {
    const today = this.today();
    const from = q.from ?? addDays(today, -30);
    const to = q.to ?? addDays(today, 30);
    if (from > to) throw badRequest('`from` must not be after `to`');

    const start = iso(startOfLocalDay(from, this.timezone));
    const end = iso(startOfLocalDay(addDays(to, 1), this.timezone));
    const front = q.front_id ? 'AND front_id = ?' : '';
    const frontArgs = q.front_id ? [q.front_id] : [];

    type Keyed = { key: string; item: ScheduleItem };
    const items: Keyed[] = [];

    const events = this.queryEvents(
      `SELECT * FROM events WHERE at >= ? AND at < ? ${front} ORDER BY seq`, start, end, ...frontArgs,
    );
    const finishing = (e: Event) => (e.entity_type === 'task' || e.entity_type === 'campaign')
      && e.action === 'status_changed' && (e.data as { status?: [string, string] }).status?.[1] === 'done';
    // finished things sit at completed_at, which can be backdated, not at the moment they were ticked
    const finished: Event[] = [];
    for (const [table, type] of [['tasks', 'task'], ['campaigns', 'campaign']] as const) {
      for (const row of this.all(
        `SELECT id, completed_at FROM ${table} WHERE deleted_at IS NULL AND status = 'done' AND completed_at >= ? AND completed_at < ?`, start, end,
      )) {
        const [last] = this.queryEvents(
          `SELECT * FROM events WHERE entity_type = ? AND entity_id = ? AND action = 'status_changed' ORDER BY seq DESC LIMIT 1`, type, row.id,
        );
        if (!last || !finishing(last) || (q.front_id && last.front_id !== q.front_id)) continue;
        finished.push({ ...last, at: row.completed_at as string });
      }
    }
    const shown = [...events.filter((e) => !finishing(e)), ...finished];
    const names = this.entityNames(shown);
    const deleted = this.deletedIds(shown);
    for (const event of shown) {
      if (deleted.has(event.entity_id)) continue
      const entity_name = names.get(event.entity_id) ?? '';
      items.push({ key: event.at, item: { kind: 'event', at: event.at, event, entity_name } });
    }

    const dayKey = (date: string) => iso(startOfLocalDay(date, this.timezone));
    // fuzzy scheduled dates sit on their first day, fuzzy due dates on their last
    const scheduled = this.all(
      `SELECT t.*, c.front_id AS _front_id FROM tasks t LEFT JOIN campaigns c ON c.id = t.campaign_id
       WHERE t.deleted_at IS NULL AND t.status IN ${OPEN_TASK} AND t.scheduled_on IS NOT NULL
       ${q.front_id ? 'AND c.front_id = ?' : ''}
       ORDER BY t.position`,
      ...frontArgs,
    );
    for (const { _front_id, ...task } of scheduled) {
      const on = period(task.scheduled_on as string)?.start;
      if (!on || on < from || on > to) continue;
      items.push({
        key: dayKey(on),
        item: { kind: 'scheduled_task', on, task: this.withRules([toTask(task)])[0], front_id: (_front_id as string) ?? null },
      });
    }

    const due = this.hydrateCampaigns(this.all(
      `SELECT * FROM campaigns WHERE deleted_at IS NULL AND status NOT IN ('done', 'dropped') AND due_on IS NOT NULL
       ${front} ORDER BY position`,
      ...frontArgs,
    ));
    for (const campaign of due) {
      const on = period(campaign.due_on!)?.end;
      if (!on || on < from || on > to) continue;
      items.push({ key: dayKey(on), item: { kind: 'campaign_due', on, campaign } });
    }

    const logs = this.all(
      `SELECT w.*, t.title AS task_title, n.name AS counter_name, c.name AS _campaign_name, c.front_id AS _front_id
       FROM work_logs w LEFT JOIN campaigns c ON c.id = w.campaign_id LEFT JOIN tasks t ON t.id = w.task_id
       LEFT JOIN counters n ON n.id = w.counter_id AND n.deleted_at IS NULL
       WHERE w.deleted_at IS NULL AND (c.id IS NULL OR c.deleted_at IS NULL) AND w.worked_on BETWEEN ? AND ?
       ${q.front_id ? 'AND c.front_id = ?' : ''}
       ORDER BY w.worked_on, w.created_at`,
      from, to, ...frontArgs,
    );
    const ticked = this.withTicked(logs.map(({ _campaign_name, _front_id, ...log }) => toWorkLog(log)));
    for (const [i, { _campaign_name, _front_id }] of logs.entries()) {
      const log = ticked[i];
      const on = log.worked_on;
      items.push({
        key: dayKey(on),
        item: {
          kind: 'work_log', on, work_log: log,
          campaign_name: (_campaign_name as string | null) ?? null, front_id: (_front_id as string) ?? null,
        },
      });
    }

    // stable sort keeps seq order for equal timestamps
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
    // tags-only changes still bump version and updated_at
    const sets = fields.map((f) => `${f} = ?, `).join('');
    const result = this.db.prepare(
      `UPDATE ${table} SET ${sets}version = version + 1, updated_at = ? WHERE id = ? AND version = ?`,
    ).run(...(fields.map((f) => toColumn(changes[f][1])) as never[]), this.now(), id, version);
    // should not happen inside IMMEDIATE, but never write silently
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
    const open = new Map<string, { n: number; active: number; wakes: string | null }>();
    const today = this.today();
    for (const t of this.all(`SELECT campaign_id, scheduled_on FROM tasks WHERE deleted_at IS NULL AND status IN ${OPEN_TASK} AND campaign_id IS NOT NULL`)) {
      const c = open.get(t.campaign_id as string) ?? { n: 0, active: 0, wakes: null };
      c.n++;
      const wakes = t.scheduled_on ? wakeOn(t.scheduled_on as string) : null;
      if (wakes && wakes > today) {
        if (!c.wakes || wakes < c.wakes) c.wakes = wakes;
      } else {
        c.active++;
      }
      open.set(t.campaign_id as string, c);
    }
    const habits = new Map(
      this.all(`SELECT campaign_id, COUNT(*) n FROM habits WHERE deleted_at IS NULL AND status = 'active' GROUP BY campaign_id`)
        .map((r) => [r.campaign_id as string, r.n as number]),
    );
    const counters = groupBy(
      this.hydrateCounters(rows.length
        ? this.all(`SELECT * FROM counters WHERE deleted_at IS NULL AND campaign_id IN (${rows.map(() => '?').join(', ')}) ORDER BY position, created_at`, ...rows.map((r) => r.id))
        : []),
      (c) => c.campaign_id,
    );
    const activeHabits = groupBy(
      this.hydrateHabits(rows.length
        ? this.all(`SELECT * FROM habits WHERE deleted_at IS NULL AND status = 'active' AND campaign_id IN (${rows.map(() => '?').join(', ')}) ORDER BY position, created_at`, ...rows.map((r) => r.id))
        : []),
      (h) => h.campaign_id,
    );
    return rows.map((r) => {
      const tasks = open.get(r.id as string);
      // a campaign scheduled far off sleeps until it wakes, whatever its tasks
      const own = r.scheduled_on ? wakeOn(r.scheduled_on as string) : null;
      const asleep = own !== null && own > today;
      return {
      ...(r as Omit<Campaign, 'tag_front_ids' | 'open_task_count' | 'active_task_count' | 'wakes_on' | 'active_habit_count' | 'counters' | 'habits' | 'dormant' | 'needs_action'>),
      tag_front_ids: (tags.get(r.id as string) ?? []).map((t) => t.front_id as string),
      tasks_inherit_priority: r.tasks_inherit_priority === 1,
      tasks_inherit_dates: r.tasks_inherit_dates === 1,
      open_task_count: tasks?.n ?? 0,
      active_task_count: asleep ? 0 : tasks?.active ?? 0,
      wakes_on: asleep ? own : tasks?.wakes ?? null,
      active_habit_count: habits.get(r.id as string) ?? 0,
      counters: counters.get(r.id as string) ?? [],
      habits: activeHabits.get(r.id as string) ?? [],
      dormant: isLive(r as { status: string }) && (asleep || ((tasks?.active ?? 0) === 0 && (habits.get(r.id as string) ?? 0) === 0)),
      needs_action: campaignNeedsAction(campaignLike(r)),
      };
    });
  }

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
         UNION ALL SELECT w.id, COALESCE(c.name, 'journal') FROM work_logs w LEFT JOIN campaigns c ON c.id = w.campaign_id WHERE w.id IN (${marks})`,
        ...chunk, ...chunk, ...chunk, ...chunk, ...chunk,
      )) names.set(r.id as string, r.name as string);
    }
    return names;
  }

  private queryEvents(sql: string, ...args: unknown[]): Event[] {
    return this.all(sql, ...args).map((r) => ({ ...(r as Event), data: JSON.parse(r.data as string) }));
  }
}

function toTask(row: Row): Task {
  return { ...(row as Task), checklist: JSON.parse(row.checklist as string), sensitive: row.sensitive === 1 || row.sensitive === true,
    priority_inherit: row.priority_inherit === 1 || row.priority_inherit === true };
}

function campaignLike(r: Row): CampaignLike {
  return {
    kind: r.kind as string, status: r.status as string, priority: r.priority as CampaignLike['priority'],
    scheduled_on: r.scheduled_on as string | null, due_on: r.due_on as string | null,
    tasks_inherit_priority: r.tasks_inherit_priority === 1 || r.tasks_inherit_priority === true,
    tasks_inherit_dates: r.tasks_inherit_dates === 1 || r.tasks_inherit_dates === true,
  };
}

function toWorkLog(row: Row): WorkLog {
  return { ...(row as WorkLog), sensitive: row.sensitive === 1 || row.sensitive === true };
}

function toColumn(value: unknown): unknown {
  if (typeof value === 'boolean') return value ? 1 : 0;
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

function assertKindStatus(kind: Campaign['kind'], status: Campaign['status']): void {
  if (kind === 'ongoing' && status === 'done') throw badRequest('an ongoing campaign is never done');
}

function assertDates(input: { due_on?: string | null; scheduled_on?: string | null }): void {
  for (const field of ['due_on', 'scheduled_on'] as const) {
    const value = input[field];
    if (value && !period(value)) throw badRequest(`${field}: ${value} is not a real date`);
  }
}

// rolling counters need their window; other periods have none
function counterWindow(period: Counter['period'], windowDays: number | null): number | null {
  if (period !== 'rolling') return null;
  if (!windowDays) throw badRequest('window_days: a rolling counter needs a number of days');
  return windowDays;
}
