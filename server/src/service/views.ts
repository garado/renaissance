import { badRequest } from '../errors.ts';
import { addDays, iso, startOfLocalDay } from '../time.ts';
import { period, entryPeriod } from '../fuzzy.ts';
import { type Event, type ScheduleItem, type Query, OPEN_TASK, toTask, toWorkLog, ticked, groupBy } from './shared.ts';
import { Logs } from './logs.ts';

export class Views extends Logs {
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
    // one item per scheduled entry, on its first day
    for (const { _front_id, ...row } of scheduled) {
      const task = this.withRules([toTask(row)])[0];
      const entries = task.schedule.length ? task.schedule : [row.scheduled_on as string];
      for (const entry of entries) {
        const on = entryPeriod(entry)?.start;
        if (!on || on < from || on > to) continue;
        items.push({ key: dayKey(on), item: { kind: 'scheduled_task', on, task, front_id: (_front_id as string) ?? null } });
      }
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
}
