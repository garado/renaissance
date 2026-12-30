import { transaction } from '../db.ts';
import { badRequest, notFound } from '../errors.ts';
import { ulid } from '../ulid.ts';
import { campaignNeedsAction, isBlocked, isLive } from '../rules.ts';
import { wakeOn, nextScheduled } from '../fuzzy.ts';
import { type S, type Campaign, type Query, type WriteCtx, type Created, type Row, CAMPAIGN_FIELDS, OPEN_TASK, campaignLike, diff, actionFor, campaignStatusStamps, sameList, groupBy, assertKindStatus, assertDates, campaignRow, flag, toTask } from './shared.ts';
import { Counters } from './counters.ts';

export class Campaigns extends Counters {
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
      const blockedBy = input.blocked_by ?? [];
      this.assertBlockers(blockedBy);
      this.run(
        `INSERT INTO campaigns (id, front_id, group_id, kind, name, description, status, priority, due_on, scheduled_on, position,
           started_at, completed_at, created_at, updated_at, tasks_inherit_priority, tasks_inherit_dates, blocked_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, input.front_id, input.group_id ?? null, kind, input.name, input.description ?? null, status, input.priority ?? null, input.due_on ?? null, input.scheduled_on ?? null,
        input.position ?? this.nextPosition('SELECT MAX(position) p FROM campaigns WHERE front_id = ?', input.front_id),
        status === 'active' || status === 'done' ? now : null,
        status === 'done' ? now : null,
        now, now, input.tasks_inherit_priority ? 1 : 0, input.tasks_inherit_dates ? 1 : 0, JSON.stringify(blockedBy),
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
      const current = campaignRow(raw);
      this.assertVersion(patch.version, current, () => this.getCampaign(id));
      assertDates(patch);
      if (patch.front_id !== undefined) this.assertExists('fronts', patch.front_id, 'front_id');
      if (patch.blocked_by !== undefined) this.assertBlockers(patch.blocked_by, current.blocked_by as string[]);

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

  protected tagsOf(campaignId: string): string[] {
    return this.all('SELECT front_id FROM campaign_fronts WHERE campaign_id = ? ORDER BY front_id', campaignId)
      .map((r) => r.front_id as string);
  }

  protected normalizeTags(tags: string[], primary: string): string[] {
    const out = [...new Set(tags)].filter((t) => t !== primary).sort();
    for (const t of out) this.assertExists('fronts', t, 'tag_front_ids');
    return out;
  }

  protected setTags(campaignId: string, tags: string[]): void {
    this.run('DELETE FROM campaign_fronts WHERE campaign_id = ?', campaignId);
    for (const t of tags) {
      this.run('INSERT INTO campaign_fronts (campaign_id, front_id) VALUES (?, ?)', campaignId, t);
    }
  }

  protected assertBlockers(ids: string[], had: string[] = []): void {
    if (new Set(ids).size !== ids.length) throw badRequest('blocked_by: a task is listed twice');
    for (const id of ids) {
      if (had.includes(id)) continue;
      const row = this.row('tasks', id);
      if (!row || row.deleted_at !== null) throw badRequest(`blocked_by: ${id} does not exist`);
    }
  }

  protected openTaskIds(): Set<string> {
    return new Set(this.all(`SELECT id FROM tasks WHERE deleted_at IS NULL AND status IN ${OPEN_TASK}`).map((r) => r.id as string));
  }

  protected hydrateCampaigns(rows: Row[]): Campaign[] {
    const tags = groupBy(
      this.all('SELECT campaign_id, front_id FROM campaign_fronts ORDER BY front_id'),
      (r) => r.campaign_id as string,
    );
    const open = new Map<string, { n: number; active: number; wakes: string | null }>();
    const today = this.today();
    const openIds = this.openTaskIds();
    for (const t of this.all(`SELECT * FROM tasks WHERE deleted_at IS NULL AND status IN ${OPEN_TASK} AND campaign_id IS NOT NULL`)) {
      const c = open.get(t.campaign_id as string) ?? { n: 0, active: 0, wakes: null };
      c.n++;
      open.set(t.campaign_id as string, c);
      if (isBlocked(toTask(t).blocked_by, openIds)) continue;
      const next = nextScheduled(toTask(t).schedule, today) ?? (t.scheduled_on as string | null);
      const wakes = next ? wakeOn(next) : null;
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
      const blockedBy = (Array.isArray(r.blocked_by) ? r.blocked_by : JSON.parse((r.blocked_by as string) || '[]')) as string[];
      const blocked = isLive(r as { status: string }) && isBlocked(blockedBy, openIds);
      return {
      ...(r as Omit<Campaign, 'tag_front_ids' | 'open_task_count' | 'active_task_count' | 'wakes_on' | 'active_habit_count' | 'counters' | 'habits' | 'dormant' | 'needs_action' | 'blocked_by' | 'blocked'>),
      tag_front_ids: (tags.get(r.id as string) ?? []).map((t) => t.front_id as string),
      tasks_inherit_priority: flag(r.tasks_inherit_priority),
      tasks_inherit_dates: flag(r.tasks_inherit_dates),
      blocked_by: blockedBy,
      blocked,
      open_task_count: tasks?.n ?? 0,
      active_task_count: asleep || blocked ? 0 : tasks?.active ?? 0,
      wakes_on: asleep ? own : tasks?.wakes ?? null,
      active_habit_count: habits.get(r.id as string) ?? 0,
      counters: counters.get(r.id as string) ?? [],
      habits: activeHabits.get(r.id as string) ?? [],
      dormant: isLive(r as { status: string }) && (asleep || blocked || ((tasks?.active ?? 0) === 0 && (habits.get(r.id as string) ?? 0) === 0)),
      needs_action: campaignNeedsAction(campaignLike(r)),
      };
    });
  }
}
