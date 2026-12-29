import { transaction } from '../db.ts';
import { badRequest, notFound } from '../errors.ts';
import { addDays } from '../time.ts';
import { ulid } from '../ulid.ts';
import { type S, type Habit, type Query, type WriteCtx, type Created, type Row, HABIT_FIELDS, diff, actionFor, groupBy } from './shared.ts';
import { Groups } from './groups.ts';

export class Habits extends Groups {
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

  protected markDay(id: string, day: string, skipped: 0 | 1): boolean {
    return this.db.prepare(
      `INSERT INTO habit_checks (habit_id, day, created_at, skipped) VALUES (?, ?, ?, ?)
       ON CONFLICT (habit_id, day) DO UPDATE SET skipped = excluded.skipped, created_at = excluded.created_at
       WHERE skipped != excluded.skipped`,
    ).run(id, day, this.now(), skipped).changes === 1;
  }

  protected clearDay(id: string, day: string, skipped: 0 | 1, data: Record<string, string>, ctx: WriteCtx): Habit {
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

  protected liveHabit(id: string): Row {
    const habit = this.row('habits', id);
    if (!habit || habit.deleted_at !== null) throw notFound('Habit', id);
    return habit;
  }

  protected hydrateHabits(rows: Row[]): Habit[] {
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
}
