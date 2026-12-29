import type { Db } from '../db.ts';
import { ApiError, badRequest } from '../errors.ts';
import { type Clock, iso, localDate, startOfLocalDay, systemClock } from '../time.ts';
import { ulid } from '../ulid.ts';
import type { CalDavConfig } from '../caldav.ts';
import { type Event, type EntityType, type EventAction, type Query, type WriteCtx, type Row, type Table, type Changes, toColumn, same, stamp } from './shared.ts';

export class Core {
  readonly db: Db;
  timezone: string;
  readonly clock: Clock;
  protected readonly caldavDefault: CalDavConfig | null;

  constructor(db: Db, opts: { timezone: string; clock?: Clock; caldav?: CalDavConfig | null }) {
    this.db = db;
    this.caldavDefault = opts.caldav ?? null;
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

  protected setting<T>(key: string, fallback: T): T {
    const row = this.get('SELECT value FROM settings WHERE key = ?', key);
    return row ? (JSON.parse(row.value as string) as T) : fallback;
  }

  protected putSetting(key: string, value: unknown): void {
    this.run(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      key, JSON.stringify(value),
    );
  }

  // finished on an earlier day: midday local time that day, or now if it's today
  protected backdateCompletion(changes: Changes, current: Row, status: string, day: string): void {
    if (status !== 'done') throw badRequest('completed_on: only for something done');
    if (day > this.today()) throw badRequest(`completed_on: ${day} is in the future`);
    const at = day === this.today() ? this.now() : iso(new Date(startOfLocalDay(day, this.timezone).getTime() + 12 * 3_600_000));
    stamp(changes, current, 'completed_at', at);
  }

  protected deleteBatchOf(id: string): string | null {
    return (this.get(
      `SELECT batch_id FROM events WHERE entity_id = ? AND action = 'deleted' ORDER BY seq DESC LIMIT 1`, id,
    )?.batch_id as string | null) ?? null;
  }

  protected deleteChange(current: Row, deleted: boolean | undefined, changes: Changes): 'delete' | 'restore' | null {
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

  protected cascade(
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

  protected assertNotFuture(date: string): void {
    if (date > this.today()) throw badRequest(`worked_on: ${date} is in the future`);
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

  protected all(sql: string, ...args: unknown[]): Row[] {
    return this.db.prepare(sql).all(...(args as never[])).map((r) => ({ ...r }));
  }

  protected get(sql: string, ...args: unknown[]): Row | undefined {
    const r = this.db.prepare(sql).get(...(args as never[]));
    return r ? { ...r } : undefined;
  }

  protected run(sql: string, ...args: unknown[]): void {
    this.db.prepare(sql).run(...(args as never[]));
  }

  protected row(table: Table, id: string): Row | undefined {
    return this.get(`SELECT * FROM ${table} WHERE id = ?`, id);
  }

  protected assertExists(table: 'fronts' | 'campaigns', id: string, field: string): void {
    const row = this.row(table, id);
    if (!row || (table === 'campaigns' && row.deleted_at !== null)) throw badRequest(`${field}: ${id} does not exist`);
  }

  protected assertVersion(sent: number, current: Row, load: () => unknown): void {
    if (sent !== current.version) {
      throw new ApiError('version_conflict',
        `version ${sent} is stale; current version is ${current.version}`, { current: load() });
    }
  }

  protected nextPosition(sql: string, ...args: unknown[]): number {
    const p = this.get(sql, ...args)?.p as number | null | undefined;
    return p == null ? 1 : Math.floor(p) + 1;
  }

  protected nextTaskPosition(campaignId: string | null): number {
    return campaignId
      ? this.nextPosition('SELECT MAX(position) p FROM tasks WHERE campaign_id = ?', campaignId)
      : this.nextPosition('SELECT MAX(position) p FROM tasks WHERE campaign_id IS NULL');
  }

  protected writeChanges(table: Table, id: string, version: number, changes: Changes): void {
    const fields = Object.keys(changes);
    // tags-only changes still bump version and updated_at
    const sets = fields.map((f) => `${f} = ?, `).join('');
    const result = this.db.prepare(
      `UPDATE ${table} SET ${sets}version = version + 1, updated_at = ? WHERE id = ? AND version = ?`,
    ).run(...(fields.map((f) => toColumn(changes[f][1])) as never[]), this.now(), id, version);
    // should not happen inside IMMEDIATE, but never write silently
    if (result.changes !== 1) throw new ApiError('version_conflict', `${table} ${id} changed concurrently`);
  }

  protected appendEvent(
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

  protected touchFront(frontId: string | null): void {
    if (frontId) this.run('UPDATE fronts SET last_touched_at = ? WHERE id = ?', this.now(), frontId);
  }

  protected frontOfCampaign(campaignId: string | null): string | null {
    if (!campaignId) return null;
    return (this.get('SELECT front_id FROM campaigns WHERE id = ?', campaignId)?.front_id as string) ?? null;
  }

  protected deletedIds(events: Event[]): Set<string> {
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

  protected entityNames(events: Event[]): Map<string, string> {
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

  protected queryEvents(sql: string, ...args: unknown[]): Event[] {
    return this.all(sql, ...args).map((r) => ({ ...(r as Event), data: JSON.parse(r.data as string) }));
  }
}
