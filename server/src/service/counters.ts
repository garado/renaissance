import { transaction } from '../db.ts';
import { badRequest, notFound } from '../errors.ts';
import { addDays } from '../time.ts';
import { ulid } from '../ulid.ts';
import { atPrecision, period } from '../fuzzy.ts';
import { type S, type Counter, type Query, type WriteCtx, type Created, type Row, COUNTER_FIELDS, diff, actionFor, groupBy, counterWindow } from './shared.ts';
import { Habits } from './habits.ts';

export class Counters extends Habits {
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
  protected assertCounting(campaignId: string | null, counterId: string | null, amount: number | null): void {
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

  protected hydrateCounters(rows: Row[]): Counter[] {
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
}
