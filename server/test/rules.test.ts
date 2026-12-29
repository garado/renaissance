import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { campaignNeedsAction, deferredUntil, effectiveDue, effectivePriority, taskNeedsAction, type CampaignLike, type TaskLike } from '../src/rules.ts';
import { setup } from './helpers.ts';

const task = (extra: Partial<TaskLike> = {}): TaskLike =>
  ({ status: 'todo', priority: null, priority_inherit: false, scheduled_on: null, due_on: null, ...extra });
const campaign = (extra: Partial<CampaignLike> = {}): CampaignLike =>
  ({ kind: 'project', status: 'active', priority: null, scheduled_on: null, due_on: null, tasks_inherit_priority: false, tasks_inherit_dates: false, ...extra });

describe('rules', () => {
  test('priority: inherit beats own, own beats a campaign that hands it down', () => {
    const c = campaign({ priority: 'low', tasks_inherit_priority: true });
    assert.equal(effectivePriority(task({ priority: 'high', priority_inherit: true }), c), 'low');
    assert.equal(effectivePriority(task({ priority: 'high' }), c), 'high');
    assert.equal(effectivePriority(task(), c), 'low');
    assert.equal(effectivePriority(task(), campaign({ priority: 'low' })), null);
    assert.equal(effectivePriority(task({ priority_inherit: true }), null), null);
  });

  test('due: own, else the campaign\'s only when its tasks go by its dates', () => {
    assert.equal(effectiveDue(task({ due_on: '2027-01' }), campaign({ due_on: '2045', tasks_inherit_dates: true })), '2027-01');
    assert.equal(effectiveDue(task(), campaign({ due_on: '2045', tasks_inherit_dates: true })), '2045');
    assert.equal(effectiveDue(task(), campaign({ due_on: '2045' })), null);
  });

  test('deferred: open tasks scheduled past their wake date', () => {
    assert.equal(deferredUntil(task({ scheduled_on: '2027-04' }), '2026-12-28'), '2027-03-01');
    assert.equal(deferredUntil(task({ scheduled_on: '2027-01-02' }), '2026-12-28'), null);
    assert.equal(deferredUntil(task({ scheduled_on: '2027-04', status: 'done' }), '2026-12-28'), null);
  });

  test('needs action: tasks and campaigns', () => {
    assert.equal(taskNeedsAction(task({ priority: 'low' }), null), true);
    assert.equal(taskNeedsAction(task({ priority: 'low', due_on: '2027' }), null), false);
    assert.equal(taskNeedsAction(task(), campaign({ priority: 'low', tasks_inherit_priority: true, tasks_inherit_dates: true })), false);
    assert.equal(taskNeedsAction(task({ status: 'done' }), null), false);
    assert.equal(campaignNeedsAction(campaign({ priority: 'low' })), true);
    assert.equal(campaignNeedsAction(campaign({ priority: 'low', kind: 'ongoing' })), false);
    assert.equal(campaignNeedsAction(campaign({ status: 'done' })), false);
  });

  test('the API returns the derived fields', async () => {
    const { req, front, campaign: make, task: makeTask } = await setup();
    const c = await make((await front()).id, { kind: 'ongoing', priority: 'low' });
    const on = (await req('PATCH', `/campaigns/${c.id}`, { version: c.version, tasks_inherit_priority: true, tasks_inherit_dates: true, due_on: '2045' })).body;
    assert.deepEqual([on.dormant, on.needs_action], [true, false]);
    const t = await makeTask({ campaign_id: c.id, scheduled_on: '2027-04' });
    assert.deepEqual([t.effective_priority, t.effective_due, t.deferred_until, t.needs_action], ['low', '2045', '2027-03-01', false]);
    const board = (await req('GET', '/board')).body;
    assert.equal(board.campaigns[0].tasks[0].effective_priority, 'low');
    assert.equal((await req('GET', `/campaigns/${c.id}`)).body.dormant, true);
  });
});
