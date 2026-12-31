import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { Decrypter } from 'age-encryption';
import { parse as parseYaml } from 'yaml';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Service } from '../src/service.ts';
import { wakeOn } from '../src/fuzzy.ts';
import { checkIntegrity } from '../src/backup.ts';
import { openDb } from '../src/db.ts';
import { setup, TZ } from './helpers.ts';

describe('auth', () => {
  test('health needs no token and reports the server timezone and today', async () => {
    const { app } = await setup();
    const res = await app.inject({ url: '/health' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(
      { tz: res.json().timezone, today: res.json().today },
      { tz: 'America/Los_Angeles', today: '2026-12-23' },
    );
  });

  test('missing or wrong token is 401 with the error shape', async () => {
    const { app } = await setup();
    for (const authorization of [undefined, 'Bearer nope', 'Basic abc']) {
      const res = await app.inject({ url: '/fronts', headers: authorization ? { authorization } : {} });
      assert.equal(res.statusCode, 401);
      assert.equal(res.json().error.code, 'unauthorized');
    }
  });

  test('event source comes from the token', async () => {
    const { req, app, phoneToken, lastEvent } = await setup();
    await req('POST', '/tasks', { title: 'from web' });
    assert.equal((await lastEvent()).source, 'test');
    await app.inject({
      method: 'POST', url: '/tasks', payload: { title: 'from phone' },
      headers: { authorization: `Bearer ${phoneToken}` },
    });
    assert.equal((await lastEvent()).source, 'phone');
  });
});

describe('validation', () => {
  test('unknown fields, bad enums, bad dates and bad ids are 400', async () => {
    const { req, front } = await setup();
    const f = await front();
    const cases: [string, string, object][] = [
      ['POST', '/fronts', { slug: 'x', name: 'X', color: 'red' }],
      ['POST', '/fronts', { slug: 'Not A Slug', name: 'X' }],
      ['POST', '/campaigns', { front_id: f.id, name: 'X', status: 'paused' }],
      ['POST', '/tasks', { title: 'X', scheduled_on: '2026-13-45' }],
      ['POST', '/tasks', { title: 'X', id: 'not-a-ulid' }],
      ['POST', '/tasks', { title: '' }],
      ['PATCH', `/fronts/${f.id}`, { name: 'no version' }],
    ];
    for (const [method, url, body] of cases) {
      const res = await req(method, url, body);
      assert.equal(res.status, 400, `${method} ${url} ${JSON.stringify(body)}`);
      assert.equal(res.body.error.code, 'bad_request');
    }
  });

  test('references to missing fronts or campaigns are 400', async () => {
    const { req } = await setup();
    const missing = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
    assert.equal((await req('POST', '/campaigns', { front_id: missing, name: 'X' })).status, 400);
    assert.equal((await req('POST', '/tasks', { title: 'X', campaign_id: missing })).status, 400);
  });

  test('unknown ids are 404, unknown routes are 404', async () => {
    const { req } = await setup();
    assert.equal((await req('GET', '/tasks/01ARZ3NDEKTSV4RRFFQ69G5FAV')).status, 404);
    assert.equal((await req('GET', '/nope')).status, 404);
  });

  test('X-Batch-Id must be a ULID and is stored on the event', async () => {
    const { req, lastEvent } = await setup();
    assert.equal((await req('POST', '/tasks', { title: 'X' }, { 'x-batch-id': 'nope' })).status, 400);
    const batch = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
    await req('POST', '/tasks', { title: 'X' }, { 'x-batch-id': batch });
    assert.equal((await lastEvent()).batch_id, batch);
  });
});

describe('events', () => {
  test('every write appends exactly one event, in the same transaction', async () => {
    const { req, eventCount, front, campaign, task } = await setup();
    const f = await front();
    assert.equal(eventCount(), 1);
    const c = await campaign(f.id);
    assert.equal(eventCount(), 2);
    const t = await task({ campaign_id: c.id });
    assert.equal(eventCount(), 3);
    await req('PATCH', `/tasks/${t.id}`, { version: 1, status: 'started', title: 'Renamed' });
    assert.equal(eventCount(), 4);
    await req('PATCH', `/campaigns/${c.id}`, { version: 1, name: 'The Great War' });
    assert.equal(eventCount(), 5);
    await req('PATCH', `/fronts/${f.id}`, { version: 1, status: 'paused' });
    assert.equal(eventCount(), 6);
  });

  test('failed writes leave no event and no change', async () => {
    const { req, eventCount, front, task } = await setup();
    const f = await front();
    const t = await task();
    const before = eventCount();
    assert.equal((await req('POST', '/fronts', { slug: 'intellectual', name: 'dup' })).status, 409);
    assert.equal((await req('PATCH', `/tasks/${t.id}`, { version: 7, title: 'stale' })).status, 409);
    assert.equal((await req('PATCH', `/fronts/${f.id}`, { version: 1, status: 'bogus' })).status, 400);
    assert.equal(eventCount(), before);
    assert.equal((await req('GET', `/tasks/${t.id}`)).body.title, t.title);
  });

  test('a no-op patch writes no event and keeps the version', async () => {
    const { req, eventCount, task } = await setup();
    const t = await task();
    const before = eventCount();
    const res = await req('PATCH', `/tasks/${t.id}`, { version: 1, title: t.title });
    assert.equal(res.status, 200);
    assert.equal(res.body.version, 1);
    assert.equal(eventCount(), before);
  });

  test('created events hold the entity; updates hold [old, new] diffs', async () => {
    const { req, lastEvent, task } = await setup();
    const t = await task();
    const created = await lastEvent();
    assert.equal(created.action, 'created');
    assert.equal(created.data.title, t.title);
    await req('PATCH', `/tasks/${t.id}`, { version: 1, title: 'New title' });
    const updated = await lastEvent();
    assert.equal(updated.action, 'updated');
    assert.deepEqual(updated.data, { title: [t.title, 'New title'] });
  });

  test('actions: status_changed, moved, reordered', async () => {
    const { req, lastEvent, front, campaign, task } = await setup();
    const f = await front();
    const c = await campaign(f.id);
    const t = await task();
    await req('PATCH', `/tasks/${t.id}`, { version: 1, position: 5.5 });
    assert.equal((await lastEvent()).action, 'reordered');
    await req('PATCH', `/tasks/${t.id}`, { version: 2, campaign_id: c.id });
    const moved = await lastEvent();
    assert.equal(moved.action, 'moved');
    assert.deepEqual(moved.data.campaign_id, [null, c.id]);
    assert.equal(moved.front_id, f.id);
    await req('PATCH', `/tasks/${t.id}`, { version: 3, status: 'done', title: 'and renamed' });
    assert.equal((await lastEvent()).action, 'status_changed');
  });

  test('events are append-only at the database level', async () => {
    const { db, task } = await setup();
    await task();
    assert.throws(() => db.exec(`UPDATE events SET source = 'x'`), /append-only/);
    assert.throws(() => db.exec('DELETE FROM events'), /append-only/);
  });

  test('GET /events/cursor returns the latest seq', async () => {
    const { req, task } = await setup();
    assert.deepEqual((await req('GET', '/events/cursor')).body, { last_seq: 0 });
    await task();
    await task();
    assert.deepEqual((await req('GET', '/events/cursor')).body, { last_seq: 2 });
  });

  test('GET /events?after= follows new changes by seq', async () => {
    const { req, task } = await setup();
    await task();
    const all = (await req('GET', '/events')).body;
    const last = all.at(-1).seq;
    assert.deepEqual((await req('GET', `/events?after=${last}`)).body, []);
    await task({ title: 'another' });
    const next = (await req('GET', `/events?after=${last}`)).body;
    assert.equal(next.length, 1);
    assert.equal(next[0].seq, last + 1);
  });
});

describe('idempotent creates and versions', () => {
  test('re-sending a create with the same id returns 200 and the original', async () => {
    const { req, eventCount } = await setup();
    const id = '01MAKDNK72ZMMNS8MGA284MSAH';
    const first = await req('POST', '/tasks', { id, title: 'Captured on the phone' });
    assert.equal(first.status, 201);
    const before = eventCount();
    const retry = await req('POST', '/tasks', { id, title: 'Captured on the phone' });
    assert.equal(retry.status, 200);
    assert.deepEqual(retry.body, first.body);
    assert.equal(eventCount(), before);
  });

  test('stale version is 409 with the current entity in details', async () => {
    const { req, task } = await setup();
    const t = await task();
    await req('PATCH', `/tasks/${t.id}`, { version: 1, title: 'web edit' });
    const res = await req('PATCH', `/tasks/${t.id}`, { version: 1, status: 'done' });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'version_conflict');
    assert.equal(res.body.error.details.current.title, 'web edit');
    assert.equal(res.body.error.details.current.version, 2);
  });
});

describe('status rules', () => {
  test('task timestamps follow status', async () => {
    const { req, clock, task } = await setup();
    const t = await task();
    assert.equal(t.started_at, null);
    clock.advance(10);
    const started = (await req('PATCH', `/tasks/${t.id}`, { version: 1, status: 'started' })).body;
    assert.equal(started.started_at, '2026-12-23T18:10:00.000Z');
    clock.advance(10);
    const done = (await req('PATCH', `/tasks/${t.id}`, { version: 2, status: 'done' })).body;
    assert.equal(done.started_at, '2026-12-23T18:10:00.000Z');
    assert.equal(done.completed_at, '2026-12-23T18:20:00.000Z');
    const reopened = (await req('PATCH', `/tasks/${t.id}`, { version: 3, status: 'todo' })).body;
    assert.equal(reopened.started_at, null);
    assert.equal(reopened.completed_at, null);
  });

  test('campaign timestamps follow status', async () => {
    const { req, front, campaign } = await setup();
    const f = await front();
    const c = await campaign(f.id, { status: 'next' });
    assert.equal(c.started_at, null);
    const active = (await req('PATCH', `/campaigns/${c.id}`, { version: 1, status: 'active' })).body;
    assert.ok(active.started_at);
    const done = (await req('PATCH', `/campaigns/${c.id}`, { version: 2, status: 'done' })).body;
    assert.ok(done.completed_at);
    assert.equal(done.started_at, active.started_at);
  });
});

describe('fronts: last touched counts only progress', () => {
  test('progress touches the front; edits do not', async () => {
    const { req, clock, front, campaign, task } = await setup();
    const f = await front();
    assert.equal(f.last_touched_at, null);
    const touched = async () => (await req('GET', `/fronts/${f.id}`)).body.last_touched_at;

    clock.set('2026-12-23T19:00:00.000Z');
    const c = await campaign(f.id, { status: 'next' });
    assert.equal(await touched(), '2026-12-23T19:00:00.000Z', 'campaign created');

    clock.set('2026-12-23T20:00:00.000Z');
    await req('PATCH', `/campaigns/${c.id}`, { version: 1, name: 'Renamed' });
    await req('PATCH', `/fronts/${f.id}`, { version: 1, description: 'edited' });
    assert.equal(await touched(), '2026-12-23T19:00:00.000Z', 'renames are not progress');

    const t = await task({ campaign_id: c.id });
    assert.equal(await touched(), '2026-12-23T20:00:00.000Z', 'task created');

    clock.set('2026-12-23T21:00:00.000Z');
    await req('PATCH', `/tasks/${t.id}`, { version: 1, title: 'Renamed task' });
    await req('PATCH', `/tasks/${t.id}`, { version: 2, status: 'dropped' });
    assert.equal(await touched(), '2026-12-23T20:00:00.000Z', 'rename and drop are not progress');

    await req('PATCH', `/tasks/${t.id}`, { version: 3, status: 'done' });
    assert.equal(await touched(), '2026-12-23T21:00:00.000Z', 'task done');
  });

  test('touching a front does not bump its version', async () => {
    const { req, front, campaign } = await setup();
    const f = await front();
    await campaign(f.id);
    const after = (await req('GET', `/fronts/${f.id}`)).body;
    assert.equal(after.version, 1);
    assert.equal(after.campaign_counts.active, 1);
  });

  test('slugs are unique', async () => {
    const { req, front } = await setup();
    const a = await front('a');
    await front('b');
    const res = await req('PATCH', `/fronts/${a.id}`, { version: 1, slug: 'b' });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'conflict');
  });
});

describe('campaigns', () => {
  test('tags are secondary fronts and never include the primary', async () => {
    const { req, front, campaign } = await setup();
    const a = await front('a');
    const b = await front('b');
    const c = await campaign(a.id, { tag_front_ids: [b.id, a.id] });
    assert.deepEqual(c.tag_front_ids, [b.id]);
    const moved = (await req('PATCH', `/campaigns/${c.id}`, { version: 1, front_id: b.id })).body;
    assert.equal(moved.front_id, b.id);
    assert.deepEqual(moved.tag_front_ids, []);
    const ev = (await req('GET', `/events?entity_id=${c.id}`)).body.at(-1);
    assert.equal(ev.action, 'moved');
    assert.deepEqual(ev.data.tag_front_ids, [[b.id], []]);
  });

  test('changing only the tags works and bumps the version', async () => {
    const { req, lastEvent, front, campaign } = await setup();
    const a = await front('a');
    const b = await front('b');
    const c = await campaign(a.id);
    const res = await req('PATCH', `/campaigns/${c.id}`, { version: 1, tag_front_ids: [b.id] });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.tag_front_ids, [b.id]);
    assert.equal(res.body.version, 2);
    const ev = await lastEvent();
    assert.equal(ev.action, 'updated');
    assert.deepEqual(ev.data, { tag_front_ids: [[], [b.id]] });
  });

  test('list filters by status and front', async () => {
    const { req, front, campaign } = await setup();
    const a = await front('a');
    const b = await front('b');
    await campaign(a.id, { name: 'A1' });
    await campaign(a.id, { name: 'A2', status: 'someday' });
    await campaign(b.id, { name: 'B1' });
    assert.deepEqual((await req('GET', `/campaigns?front_id=${a.id}`)).body.map((c: any) => c.name), ['A1', 'A2']);
    assert.deepEqual((await req('GET', '/campaigns?status=active')).body.map((c: any) => c.name), ['A1', 'B1']);
  });
});

describe('views', () => {
  test('today, started and inbox', async () => {
    const { req, front, campaign, task } = await setup();
    const c = await campaign((await front()).id);
    await task({ title: 'overdue', campaign_id: c.id, scheduled_on: '2026-12-20' });
    await task({ title: 'today', scheduled_on: '2026-12-23' });
    await task({ title: 'tomorrow', scheduled_on: '2026-12-24' });
    await task({ title: 'done today', scheduled_on: '2026-12-23', status: 'done' });
    await task({ title: 'started', campaign_id: c.id, status: 'started' });
    const titles = async (url: string) => (await req('GET', url)).body.map((t: any) => t.title);
    assert.deepEqual(await titles('/tasks?view=today'), ['overdue', 'today']);
    assert.deepEqual(await titles('/tasks?view=started'), ['started']);
    assert.deepEqual(await titles('/tasks?view=inbox'), ['today', 'tomorrow']);
  });

  test('"today" uses the server timezone, not UTC', async () => {
    const { req, clock, task } = await setup();
    await task({ title: 'the 24th', scheduled_on: '2026-12-24' });
    clock.set('2026-12-24T07:00:00.000Z');
    assert.deepEqual((await req('GET', '/tasks?view=today')).body, []);
    clock.set('2026-12-24T08:00:00.000Z');
    assert.equal((await req('GET', '/tasks?view=today')).body.length, 1);
  });

  test('board: inbox plus active campaigns with open tasks', async () => {
    const { req, front, campaign, task } = await setup();
    const f = await front();
    const active = await campaign(f.id, { name: 'Active' });
    await campaign(f.id, { name: 'Someday', status: 'someday' });
    await task({ title: 'in inbox' });
    await task({ title: 'open', campaign_id: active.id });
    await task({ title: 'finished', campaign_id: active.id, status: 'done' });
    await task({ title: 'dropped', campaign_id: active.id, status: 'dropped' });

    const board = (await req('GET', '/board')).body;
    assert.equal(board.last_seq, (await req('GET', '/events?limit=1000')).body.at(-1).seq);
    assert.deepEqual(board.inbox.map((t: any) => t.title), ['in inbox']);
    assert.deepEqual(board.campaigns.map((c: any) => c.name), ['Active']);
    assert.deepEqual(board.campaigns[0].tasks.map((t: any) => t.title), ['open']);

    const withDone = (await req('GET', '/board?include_done=true')).body;
    assert.deepEqual(withDone.campaigns[0].tasks.map((t: any) => t.title), ['open', 'finished']);
  });

  test('new tasks go to the end of their column; moved tasks too', async () => {
    const { req, front, campaign, task } = await setup();
    const c = await campaign((await front()).id);
    const a = await task({ title: 'a', campaign_id: c.id });
    const b = await task({ title: 'b', campaign_id: c.id });
    const x = await task({ title: 'x' });
    assert.ok(b.position > a.position);
    const moved = (await req('PATCH', `/tasks/${x.id}`, { version: 1, campaign_id: c.id })).body;
    assert.ok(moved.position > b.position);
  });

  test('schedule: past events, scheduled tasks and campaign due dates in time order', async () => {
    const { req, clock, front, campaign, task } = await setup();
    clock.set('2026-12-20T18:00:00.000Z');
    const f = await front();
    const c = await campaign(f.id, { due_on: '2026-12-31' });
    clock.set('2026-12-23T18:00:00.000Z');
    await task({ title: 'next week', campaign_id: c.id, scheduled_on: '2026-12-28' });
    await task({ title: 'unscheduled' });
    await task({ title: 'done', scheduled_on: '2026-12-26', status: 'done' });

    const s = (await req('GET', '/schedule?from=2026-12-01&to=2027-01-31')).body;
    assert.equal(s.today, '2026-12-23');
    const summary = s.items.map((i: any) =>
      i.kind === 'event' ? `event:${i.event.entity_type}:${i.event.action}`
        : i.kind === 'scheduled_task' ? `task:${i.task.title}@${i.on}`
          : `due:${i.campaign.name}@${i.on}`);
    assert.deepEqual(summary, [
      'event:front:created', 'event:campaign:created',
      'event:task:created', 'event:task:created', 'event:task:created',
      'task:next week@2026-12-28', 'due:World War I@2026-12-31',
    ]);
    const scheduled = s.items.find((i: any) => i.kind === 'scheduled_task');
    assert.equal(scheduled.front_id, f.id);
  });

  test('schedule filters by front and rejects from > to', async () => {
    const { req, front, campaign } = await setup();
    const a = await front('a');
    const b = await front('b');
    await campaign(b.id, { due_on: '2026-12-31' });
    const s = (await req('GET', `/schedule?front_id=${a.id}`)).body;
    assert.deepEqual(s.items.map((i: any) => i.kind), ['event']);
    assert.equal((await req('GET', '/schedule?from=2027-01-02&to=2027-01-01')).status, 400);
  });
});

describe('transactions', () => {
  test('a failing COMMIT rolls back and leaves later transactions working', async () => {
    const { openDb, transaction } = await import('../src/db.ts');
    const db = openDb(':memory:');
    db.exec('CREATE TABLE t (x INTEGER); CREATE TABLE p (id INTEGER PRIMARY KEY);');
    db.exec('CREATE TABLE c (p INTEGER REFERENCES p (id) DEFERRABLE INITIALLY DEFERRED)');
    assert.throws(() => transaction(db, () => db.exec('INSERT INTO c VALUES (42)')));
    assert.equal(db.isTransaction, false);
    transaction(db, () => transaction(db, () => db.exec('INSERT INTO t VALUES (1)')));
    assert.equal(db.prepare('SELECT COUNT(*) n FROM t').get()!.n, 1);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM c').get()!.n, 0);
  });

  test('a failing inner savepoint rolls back only the inner part', async () => {
    const { openDb, transaction } = await import('../src/db.ts');
    const db = openDb(':memory:');
    db.exec('CREATE TABLE t (x INTEGER)');
    transaction(db, () => {
      db.exec('INSERT INTO t VALUES (1)');
      assert.throws(() => transaction(db, () => { db.exec('INSERT INTO t VALUES (2)'); throw new Error('inner'); }));
    });
    assert.deepEqual(db.prepare('SELECT x FROM t').all().map((r) => r.x), [1]);
  });
});

describe('front colours', () => {
  test('new fronts take the next palette colour; colour can be changed', async () => {
    const { req, front } = await setup();
    const { FRONT_PALETTE } = await import('../src/service.ts');
    const a = await front('a');
    const b = await front('b');
    assert.equal(a.color, FRONT_PALETTE[0]);
    assert.equal(b.color, FRONT_PALETTE[1]);
    const c = await front('c', { color: '#123abc' });
    assert.equal(c.color, '#123abc');
    const res = await req('PATCH', `/fronts/${a.id}`, { version: 1, color: '#000000' });
    assert.equal(res.body.color, '#000000');
    assert.equal((await req('PATCH', `/fronts/${b.id}`, { version: 1, color: 'red' })).status, 400);
  });

  test('migration 002 colours fronts that already existed, in board order', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const { migrate } = await import('../src/db.ts');
    const { readFileSync } = await import('node:fs');
    const db = new DatabaseSync(':memory:');
    db.exec(readFileSync(new URL('../migrations/001_init.sql', import.meta.url), 'utf8'));
    db.exec(`CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL) STRICT;
      INSERT INTO schema_migrations VALUES ('001_init.sql', 'x');
      INSERT INTO fronts (id, slug, name, position, created_at, updated_at) VALUES
        ('B', 'b', 'B', 2, 'x', 'x'), ('A', 'a', 'A', 1, 'x', 'x');`);
    migrate(db);
    assert.deepEqual(
      db.prepare('SELECT slug, color FROM fronts ORDER BY position').all().map((r) => [r.slug, r.color]),
      [['a', '#e06c75'], ['b', '#e5a04b']],
    );
  });
});

describe('checklists', () => {
  test('a task holds a checklist; PATCH replaces it and logs the diff', async () => {
    const { req, lastEvent, task } = await setup();
    const t = await task({ checklist: [{ text: 'chapter 1', done: false }, { text: 'chapter 2', done: false }] });
    assert.equal(t.checklist.length, 2);
    const next = [{ text: 'chapter 1', done: true }, { text: 'chapter 2', done: false }];
    const res = await req('PATCH', `/tasks/${t.id}`, { version: 1, checklist: next });
    assert.deepEqual(res.body.checklist, next);
    const ev = await lastEvent();
    assert.equal(ev.action, 'updated');
    assert.deepEqual(ev.data.checklist, [t.checklist, next]);
    assert.deepEqual((await req('GET', '/board')).body.inbox[0].checklist, next);
  });

  test('an unchanged checklist is a no-op', async () => {
    const { req, eventCount, task } = await setup();
    const t = await task({ checklist: [{ text: 'x', done: false }] });
    const before = eventCount();
    const res = await req('PATCH', `/tasks/${t.id}`, { version: 1, checklist: [{ text: 'x', done: false }] });
    assert.equal(res.body.version, 1);
    assert.equal(eventCount(), before);
  });

  test('ticking an item is progress; unticking or editing is not', async () => {
    const { req, clock, front, campaign, task } = await setup();
    const f = await front();
    const c = await campaign(f.id);
    const t = await task({ campaign_id: c.id, checklist: [{ text: 'a', done: false }] });
    const touched = async () => (await req('GET', `/fronts/${f.id}`)).body.last_touched_at;
    const start = await touched();
    clock.advance(60);
    await req('PATCH', `/tasks/${t.id}`, { version: 1, checklist: [{ text: 'renamed', done: false }] });
    assert.equal(await touched(), start);
    await req('PATCH', `/tasks/${t.id}`, { version: 2, checklist: [{ text: 'renamed', done: true }] });
    assert.equal(await touched(), '2026-12-23T19:00:00.000Z');
  });

  test('invalid checklist items are 400', async () => {
    const { req } = await setup();
    for (const checklist of [[{ text: '', done: false }], [{ text: 'x' }], [{ text: 'x', done: false, extra: 1 }], 'nope']) {
      assert.equal((await req('POST', '/tasks', { title: 'x', checklist })).status, 400, JSON.stringify(checklist));
    }
  });
});

describe('client tokens', () => {
  test('rotating a token keeps the client name and retires the old token', async () => {
    const { app, db, token } = await setup();
    const { rotateClientToken } = await import('../src/auth.ts');
    const fresh = rotateClientToken(db, 'test');
    const get = (t: string) => app.inject({ url: '/fronts', headers: { authorization: `Bearer ${t}` } });
    assert.equal((await get(token)).statusCode, 401);
    assert.equal((await get(fresh)).statusCode, 200);
    assert.throws(() => rotateClientToken(db, 'nobody'), /No client/);
  });
});

describe('schedule names', () => {
  test('events carry the current name of their entity', async () => {
    const { req, task } = await setup();
    const t = await task({ title: 'Old title' });
    await req('PATCH', `/tasks/${t.id}`, { version: 1, title: 'New title', status: 'done' });
    const s = (await req('GET', '/schedule')).body;
    const names = s.items.filter((i: any) => i.kind === 'event').map((i: any) => i.entity_name);
    assert.deepEqual(names, ['New title', 'New title']);
  });
});

describe('work logs', () => {
  test('logging work writes one event, touches the front, and shows in schedule', async () => {
    const { req, clock, eventCount, lastEvent, front, campaign } = await setup();
    const f = await front();
    const c = await campaign(f.id);
    clock.advance(60);
    const before = eventCount();
    const res = await req('POST', '/work-logs', { campaign_id: c.id, minutes: 90, note: 'read ch. 4' });
    assert.equal(res.status, 201);
    assert.equal(res.body.worked_on, '2026-12-23');
    assert.equal(eventCount(), before + 1);
    const ev = await lastEvent();
    assert.deepEqual([ev.entity_type, ev.action, ev.front_id, ev.campaign_id], ['work_log', 'created', f.id, c.id]);
    assert.equal((await req('GET', `/fronts/${f.id}`)).body.last_touched_at, '2026-12-23T19:00:00.000Z');

    const s = (await req('GET', '/schedule')).body;
    const log = s.items.find((i: any) => i.kind === 'work_log');
    assert.deepEqual([log.on, log.campaign_name, log.front_id, log.work_log.minutes], ['2026-12-23', 'World War I', f.id, 90]);
    const logEvent = s.items.find((i: any) => i.kind === 'event' && i.event.entity_type === 'work_log');
    assert.equal(logEvent.entity_name, 'World War I');
  });

  test('past dates are fine; future dates, bad durations and missing campaigns are 400', async () => {
    const { req, front, campaign } = await setup();
    const c = await campaign((await front()).id);
    assert.equal((await req('POST', '/work-logs', { campaign_id: c.id, worked_on: '2026-11-02' })).status, 201);
    assert.equal((await req('POST', '/work-logs', { campaign_id: c.id, worked_on: '2026-12-24' })).status, 400);
    assert.equal((await req('POST', '/work-logs', { campaign_id: c.id, minutes: 0 })).status, 400);
    assert.equal((await req('POST', '/work-logs', { campaign_id: '01ARZ3NDEKTSV4RRFFQ69G5FAV' })).status, 400);
  });

  test('a repeated create returns the original; list filters by day range', async () => {
    const { req, front, campaign } = await setup();
    const c = await campaign((await front()).id);
    const id = '01MAKDNK72ZMMNS8MGA284MSAH';
    const first = await req('POST', '/work-logs', { id, campaign_id: c.id, worked_on: '2026-12-20' });
    const again = await req('POST', '/work-logs', { id, campaign_id: c.id, worked_on: '2026-12-20' });
    assert.equal(again.status, 200);
    assert.deepEqual(again.body, first.body);
    await req('POST', '/work-logs', { campaign_id: c.id, worked_on: '2026-12-22' });
    const days = (await req('GET', '/work-logs?from=2026-12-21&to=2026-12-23')).body.map((w: any) => w.worked_on);
    assert.deepEqual(days, ['2026-12-22']);
  });

  test('editing logs an update; deleting hides it everywhere and logs a deleted event', async () => {
    const { req, lastEvent, front, campaign } = await setup();
    const c = await campaign((await front()).id);
    const w = (await req('POST', '/work-logs', { campaign_id: c.id })).body;
    const edited = (await req('PATCH', `/work-logs/${w.id}`, { version: 1, minutes: 30, note: 'x' })).body;
    assert.equal(edited.version, 2);
    assert.deepEqual((await lastEvent()).data, { minutes: [null, 30], note: [null, 'x'] });
    const deleted = (await req('PATCH', `/work-logs/${w.id}`, { version: 2, deleted: true })).body;
    assert.ok(deleted.deleted_at);
    assert.equal((await lastEvent()).action, 'deleted');
    assert.deepEqual((await req('GET', '/work-logs')).body, []);
    const kinds = (await req('GET', '/schedule')).body.items.map((i: any) => i.kind);
    assert.ok(!kinds.includes('work_log'));
    assert.equal((await req('PATCH', `/work-logs/${w.id}`, { version: 1, note: 'stale' })).status, 409);
  });

  test('migration 003 keeps every existing event and its seq', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const { migrate } = await import('../src/db.ts');
    const { readFileSync } = await import('node:fs');
    const db = new DatabaseSync(':memory:');
    const sql = (f: string) => readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8');
    db.exec(sql('001_init.sql'));
    db.exec(sql('002_front_color_task_checklist.sql'));
    db.exec(`CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL) STRICT;
      INSERT INTO schema_migrations VALUES ('001_init.sql', 'x'), ('002_front_color_task_checklist.sql', 'x');
      INSERT INTO events (id, at, source, entity_type, entity_id, action, data) VALUES
        ('E1', 't1', 'web', 'task', 'T', 'created', '{}'), ('E2', 't2', 'web', 'task', 'T', 'updated', '{}');`);
    const before = db.prepare('SELECT seq, id FROM events ORDER BY seq').all().map((r) => ({ ...r }));
    migrate(db);
    assert.deepEqual(db.prepare('SELECT seq, id FROM events ORDER BY seq').all().map((r) => ({ ...r })), before);
    db.exec(`INSERT INTO events (id, at, source, entity_type, entity_id, action, data)
      VALUES ('E3', 't3', 'web', 'work_log', 'W', 'deleted', '{}')`);
    assert.ok((db.prepare(`SELECT seq FROM events WHERE id = 'E3'`).get()!.seq as number) > (before.at(-1)!.seq as number));
    assert.throws(() => db.exec(`DELETE FROM events`), /append-only/);
  });
});

describe('timer', () => {
  test('start, run, stop: the log gets start, end and minutes', async () => {
    const { req, clock, front, campaign } = await setup();
    const f = await front();
    const c = await campaign(f.id);
    assert.equal((await req('GET', '/timer')).body.running, null);

    const started = (await req('POST', '/timer/start', { campaign_id: c.id })).body;
    assert.equal(started.stopped, null);
    assert.deepEqual([started.running.campaign_name, started.running.front_id], ['World War I', f.id]);
    assert.equal(started.running.log.started_at, '2026-12-23T18:00:00.000Z');
    assert.equal(started.running.log.ended_at, null);

    clock.advance(42);
    const { stopped } = (await req('POST', '/timer/stop')).body;
    assert.deepEqual([stopped.ended_at, stopped.minutes], ['2026-12-23T18:42:00.000Z', 42]);
    assert.equal((await req('GET', '/timer')).body.running, null);
    assert.equal((await req('GET', '/work-logs')).body[0].minutes, 42);
  });

  test('starting another timer stops the running one', async () => {
    const { req, clock, front, campaign } = await setup();
    const f = await front();
    const a = await campaign(f.id, { name: 'A' });
    const b = await campaign(f.id, { name: 'B' });
    await req('POST', '/timer/start', { campaign_id: a.id });
    clock.advance(10);
    const res = (await req('POST', '/timer/start', { campaign_id: b.id })).body;
    assert.equal(res.stopped.minutes, 10);
    assert.equal(res.running.campaign_name, 'B');
  });

  test('stop with nothing running is a no-op; a very short timer counts as 1 minute', async () => {
    const { req, clock, eventCount, front, campaign } = await setup();
    const c = await campaign((await front()).id);
    const before = eventCount();
    assert.deepEqual((await req('POST', '/timer/stop')).body, { stopped: null });
    assert.equal(eventCount(), before);
    await req('POST', '/timer/start', { campaign_id: c.id });
    clock.advance(0.2);
    assert.equal((await req('POST', '/timer/stop')).body.stopped.minutes, 1);
  });

  test('a deleted running log is no longer the timer', async () => {
    const { req, front, campaign } = await setup();
    const c = await campaign((await front()).id);
    const { running } = (await req('POST', '/timer/start', { campaign_id: c.id })).body;
    await req('PATCH', `/work-logs/${running.log.id}`, { version: running.log.version, deleted: true });
    assert.equal((await req('GET', '/timer')).body.running, null);
  });
});

describe('timer on a task', () => {
  test('logs against the task and its campaign; the title shows everywhere', async () => {
    const { req, clock, front, campaign, task } = await setup();
    const f = await front();
    const c = await campaign(f.id);
    const t = await task({ campaign_id: c.id, title: 'Read ch. 4' });
    const { running } = (await req('POST', '/timer/start', { task_id: t.id })).body;
    assert.deepEqual([running.log.task_id, running.log.task_title, running.log.campaign_id], [t.id, 'Read ch. 4', c.id]);
    clock.advance(30);
    const { stopped } = (await req('POST', '/timer/stop')).body;
    assert.equal(stopped.task_title, 'Read ch. 4');
    assert.equal((await req('GET', '/work-logs')).body[0].task_title, 'Read ch. 4');
    const s = (await req('GET', '/schedule')).body.items.find((i: any) => i.kind === 'work_log');
    assert.equal(s.work_log.task_title, 'Read ch. 4');
  });

  test('a campaign session gets several tasks afterwards', async () => {
    const { req, clock, front, campaign, task } = await setup();
    const c = await campaign((await front()).id);
    const other = await campaign((await front('social')).id, { name: 'Other' });
    const a = await task({ campaign_id: c.id, title: 'a' });
    const b = await task({ campaign_id: c.id, title: 'b' });
    const x = await task({ campaign_id: other.id, title: 'x' });
    await req('POST', '/timer/start', { campaign_id: c.id });
    clock.advance(30);
    const { stopped } = (await req('POST', '/timer/stop')).body;
    assert.deepEqual([stopped.task_id, stopped.task_ids], [null, []]);

    const edited = await req('PATCH', `/work-logs/${stopped.id}`, { version: stopped.version, task_ids: [b.id, a.id, b.id] });
    assert.deepEqual([edited.body.task_ids, edited.body.task_id, edited.body.task_title, edited.body.minutes], [[b.id, a.id], b.id, 'b', 30]);
    assert.deepEqual((await req('GET', `/work-logs?task_id=${a.id}`)).body.map((l: any) => l.id), [stopped.id]);
    assert.equal((await req('PATCH', `/work-logs/${stopped.id}`, { version: edited.body.version, task_ids: [x.id] })).status, 400);

    // deleting one of several tasks keeps the log; moving it to another campaign clears the tasks
    await req('PATCH', `/tasks/${a.id}`, { version: 1, deleted: true });
    assert.equal((await req('GET', '/work-logs')).body.length, 1);
    const moved = (await req('PATCH', `/work-logs/${stopped.id}`, { version: edited.body.version, campaign_id: other.id })).body;
    assert.deepEqual([moved.task_ids, moved.task_id], [[], null]);

    const made = (await req('POST', '/work-logs', { campaign_id: c.id, task_ids: [b.id] })).body;
    assert.deepEqual([made.task_ids, made.task_id], [[b.id], b.id]);
    assert.equal((await req('POST', '/work-logs', { note: 'journal', task_ids: [b.id] })).status, 400);
  });

  test('an inbox task, an unknown task, or nothing at all is 400', async () => {
    const { req, task } = await setup();
    const t = await task();
    assert.equal((await req('POST', '/timer/start', { task_id: t.id })).status, 400);
    assert.equal((await req('POST', '/timer/start', { task_id: '01ARZ3NDEKTSV4RRFFQ69G5FAV' })).status, 400);
    assert.equal((await req('POST', '/timer/start', {})).status, 400);
  });
});

describe('priority', () => {
  test('tasks and campaigns take high/med/low, can be cleared, and changes are logged', async () => {
    const { req, lastEvent, front, campaign, task } = await setup();
    const c = await campaign((await front()).id, { priority: 'high' });
    assert.equal(c.priority, 'high');
    const t = await task({ campaign_id: c.id });
    assert.equal(t.priority, null);
    const high = (await req('PATCH', `/tasks/${t.id}`, { version: 1, priority: 'high' })).body;
    assert.equal(high.priority, 'high');
    assert.deepEqual((await lastEvent()).data, { priority: [null, 'high'] });
    const cleared = (await req('PATCH', `/campaigns/${c.id}`, { version: 1, priority: null })).body;
    assert.equal(cleared.priority, null);
    assert.equal((await req('PATCH', `/tasks/${t.id}`, { version: 2, priority: 'urgent' })).status, 400);
  });
});

describe('deleting', () => {
  test('a deleted task vanishes everywhere and can be restored', async () => {
    const { req, lastEvent, front, campaign, task } = await setup();
    const c = await campaign((await front()).id);
    const t = await task({ campaign_id: c.id, scheduled_on: '2026-12-24' });
    await req('PATCH', `/tasks/${t.id}`, { version: 1, status: 'done' });
    const del = (await req('PATCH', `/tasks/${t.id}`, { version: 2, deleted: true })).body;
    assert.ok(del.deleted_at);
    assert.equal((await lastEvent()).action, 'deleted');
    assert.deepEqual((await req('GET', '/tasks')).body, []);
    assert.deepEqual((await req('GET', '/board?include_done=true')).body.campaigns[0].tasks, []);
    const s = (await req('GET', '/schedule')).body.items;
    assert.ok(!s.some((i: any) => i.kind === 'event' && i.event.entity_id === t.id), 'no events about it');

    const back = (await req('PATCH', `/tasks/${t.id}`, { version: del.version, deleted: false })).body;
    assert.equal(back.deleted_at, null);
    assert.equal((await req('GET', '/tasks')).body.length, 1);
  });

  test('deleting a campaign takes its tasks and work logs; restoring brings back only those', async () => {
    const { req, eventCount, front, campaign, task } = await setup();
    const f = await front();
    const c = await campaign(f.id);
    const a = await task({ campaign_id: c.id, title: 'a' });
    const b = await task({ campaign_id: c.id, title: 'b' });
    await req('POST', '/work-logs', { campaign_id: c.id, minutes: 30 });
    await req('PATCH', `/tasks/${b.id}`, { version: 1, deleted: true });

    const before = eventCount();
    const del = (await req('PATCH', `/campaigns/${c.id}`, { version: 1, deleted: true })).body;
    assert.equal(eventCount(), before + 3, 'campaign + task a + work log');
    const events = (await req('GET', '/events?limit=1000')).body.slice(-3);
    assert.ok(events.every((e: any) => e.action === 'deleted' && e.batch_id && e.batch_id === events[0].batch_id));

    assert.deepEqual((await req('GET', '/campaigns')).body, []);
    assert.deepEqual((await req('GET', '/tasks')).body, []);
    assert.deepEqual((await req('GET', '/work-logs')).body, []);
    assert.equal((await req('GET', `/fronts/${f.id}`)).body.campaign_counts.active, 0);
    assert.equal((await req('POST', '/tasks', { title: 'x', campaign_id: c.id })).status, 400);

    await req('PATCH', `/campaigns/${c.id}`, { version: del.version, deleted: false });
    assert.deepEqual((await req('GET', '/tasks')).body.map((t: any) => t.title), ['a']);
    assert.equal((await req('GET', '/work-logs')).body.length, 1);
    void a;
  });

  test('deleting a task deletes its timed work logs and stops its timer', async () => {
    const { req, front, campaign, task } = await setup();
    const c = await campaign((await front()).id);
    const t = await task({ campaign_id: c.id });
    await req('POST', '/timer/start', { task_id: t.id });
    await req('PATCH', `/tasks/${t.id}`, { version: 1, deleted: true });
    assert.equal((await req('GET', '/timer')).body.running, null);
    assert.deepEqual((await req('GET', '/work-logs')).body, []);
    assert.equal((await req('POST', '/timer/start', { task_id: t.id })).status, 400);
  });
});

describe('campaign groups', () => {
  test('create, list by front, idempotent create, rename; names are unique per front', async () => {
    const { req, lastEvent, front } = await setup();
    const f = await front();
    const other = await front('technical');
    const g = await req('POST', '/campaign-groups', { id: '01KQ0000000000000000000001', front_id: f.id, name: ' Light Phone ' });
    assert.equal(g.status, 201);
    assert.equal(g.body.name, 'Light Phone');
    assert.equal((await lastEvent()).entity_type, 'campaign_group');
    assert.equal((await req('POST', '/campaign-groups', { id: g.body.id, front_id: f.id, name: 'x' })).status, 200);
    assert.equal((await req('POST', '/campaign-groups', { front_id: f.id, name: 'light phone' })).status, 409);
    assert.equal((await req('POST', '/campaign-groups', { front_id: other.id, name: 'Light Phone' })).status, 201);
    assert.equal((await req('GET', `/campaign-groups?front_id=${f.id}`)).body.length, 1);
    assert.equal((await req('GET', '/campaign-groups')).body.length, 2);
    const renamed = (await req('PATCH', `/campaign-groups/${g.body.id}`, { version: 1, name: 'Light' })).body;
    assert.equal(renamed.name, 'Light');
    assert.deepEqual((await lastEvent()).data, { name: ['Light Phone', 'Light'] });
  });

  test('a campaign joins a group of its own front only; moving fronts ungroups it', async () => {
    const { req, front, campaign } = await setup();
    const f = await front();
    const other = await front('technical');
    const g = (await req('POST', '/campaign-groups', { front_id: f.id, name: 'Light Phone' })).body;
    const elsewhere = (await req('POST', '/campaign-groups', { front_id: other.id, name: 'Elsewhere' })).body;
    const c = await campaign(f.id, { group_id: g.id });
    assert.equal(c.group_id, g.id);
    assert.equal((await req('POST', '/campaigns', { front_id: f.id, name: 'x', group_id: elsewhere.id })).status, 400);
    assert.equal((await req('PATCH', `/campaigns/${c.id}`, { version: 1, group_id: elsewhere.id })).status, 400);
    const moved = (await req('PATCH', `/campaigns/${c.id}`, { version: 1, front_id: other.id })).body;
    assert.equal(moved.group_id, null);
    const both = (await req('PATCH', `/campaigns/${c.id}`, { version: moved.version, front_id: f.id, group_id: g.id })).body;
    assert.equal(both.group_id, g.id);
    const cleared = (await req('PATCH', `/campaigns/${c.id}`, { version: both.version, group_id: null })).body;
    assert.equal(cleared.group_id, null);
  });

  test('deleting a group ungroups its campaigns; restoring regroups only those', async () => {
    const { req, front, campaign } = await setup();
    const f = await front();
    const g = (await req('POST', '/campaign-groups', { front_id: f.id, name: 'Light Phone' })).body;
    const a = await campaign(f.id, { name: 'A', group_id: g.id });
    const b = await campaign(f.id, { name: 'B', group_id: g.id });
    await req('PATCH', `/campaigns/${b.id}`, { version: 1, group_id: null });
    const del = (await req('PATCH', `/campaign-groups/${g.id}`, { version: 1, deleted: true })).body;
    assert.ok(del.deleted_at);
    assert.deepEqual((await req('GET', '/campaign-groups')).body, []);
    assert.equal((await req('GET', `/campaigns/${a.id}`)).body.group_id, null);
    assert.equal((await req('POST', '/campaigns', { front_id: f.id, name: 'x', group_id: g.id })).status, 400);
    const again = (await req('POST', '/campaign-groups', { front_id: f.id, name: 'Light Phone' })).body;
    assert.equal((await req('PATCH', `/campaign-groups/${g.id}`, { version: del.version, deleted: false })).status, 409);
    await req('PATCH', `/campaign-groups/${again.id}`, { version: 1, deleted: true });

    const back = (await req('PATCH', `/campaign-groups/${g.id}`, { version: del.version, deleted: false })).body;
    assert.equal(back.deleted_at, null);
    assert.equal((await req('GET', `/campaigns/${a.id}`)).body.group_id, g.id);
    assert.equal((await req('GET', `/campaigns/${b.id}`)).body.group_id, null);
  });
});

describe('work logs by task', () => {
  test('task_id filters to logs timed on that task', async () => {
    const { req, clock, front, campaign, task } = await setup();
    const c = await campaign((await front()).id);
    const a = await task({ campaign_id: c.id, title: 'A' });
    await task({ campaign_id: c.id, title: 'B' });
    await req('POST', '/timer/start', { task_id: a.id });
    clock.advance(10);
    await req('POST', '/timer/stop');
    await req('POST', '/work-logs', { campaign_id: c.id, minutes: 30 });
    const logs = (await req('GET', `/work-logs?task_id=${a.id}`)).body;
    assert.equal(logs.length, 1);
    assert.equal(logs[0].task_id, a.id);
    assert.equal((await req('GET', `/work-logs?campaign_id=${c.id}`)).body.length, 2);
  });
});

describe('campaign kind', () => {
  test('project by default; ongoing is never done; open_task_count counts open tasks', async () => {
    const { req, front, campaign, task } = await setup();
    const f = await front();
    const p = await campaign(f.id);
    assert.equal(p.kind, 'project');
    assert.equal(p.open_task_count, 0);
    const o = await campaign(f.id, { name: 'Maintain site', kind: 'ongoing' });
    assert.equal(o.kind, 'ongoing');
    assert.equal((await req('POST', '/campaigns', { front_id: f.id, name: 'x', kind: 'ongoing', status: 'done' })).status, 400);
    assert.equal((await req('PATCH', `/campaigns/${o.id}`, { version: 1, status: 'done' })).status, 400);
    const t = await task({ campaign_id: o.id });
    await task({ campaign_id: o.id, status: 'done' });
    assert.equal((await req('GET', `/campaigns/${o.id}`)).body.open_task_count, 1);
    await req('PATCH', `/tasks/${t.id}`, { version: 1, status: 'done' });
    assert.equal((await req('GET', `/campaigns/${o.id}`)).body.open_task_count, 0);
    const switched = (await req('PATCH', `/campaigns/${p.id}`, { version: 1, kind: 'ongoing' })).body;
    assert.equal(switched.kind, 'ongoing');
  });
});

describe('work log on a task', () => {
  test('a hand-made log can name a task of its campaign', async () => {
    const { req, front, campaign, task } = await setup();
    const f = await front();
    const c = await campaign(f.id);
    const other = await campaign(f.id, { name: 'Other' });
    const t = await task({ campaign_id: c.id });
    const log = (await req('POST', '/work-logs', { campaign_id: c.id, task_id: t.id, note: 'idea' })).body;
    assert.equal(log.task_id, t.id);
    assert.equal(log.minutes, null);
    assert.equal((await req('POST', '/work-logs', { campaign_id: other.id, task_id: t.id })).status, 400);
  });
});

describe('ticked during a timed log', () => {
  test('subtasks ticked while the timer ran show on the log; ones ticked before or after do not', async () => {
    const { req, clock, front, campaign, task } = await setup();
    const c = await campaign((await front()).id);
    let t = await task({ campaign_id: c.id, checklist: [{ text: 'a', done: false }, { text: 'b', done: false }, { text: 'c', done: false }] });
    const tick = async (done: boolean[]) => {
      t = (await req('PATCH', `/tasks/${t.id}`, { version: t.version, checklist: t.checklist.map((i: any, n: number) => ({ text: i.text, done: done[n] })) })).body;
    };
    await tick([true, false, false]);
    clock.advance(5);
    await req('POST', '/timer/start', { task_id: t.id });
    clock.advance(5);
    await tick([true, true, false]);
    clock.advance(5);
    const running = (await req('GET', '/timer')).body.running;
    assert.deepEqual(running.log.ticked, ['b']);
    await req('POST', '/timer/stop');
    clock.advance(5);
    await tick([true, true, true]);
    const [log] = (await req('GET', '/work-logs')).body;
    assert.deepEqual(log.ticked, ['b']);
  });
});

describe('priority inheritance', () => {
  test('tasks and campaigns store their inherit flags; repeats keep the task one', async () => {
    const { req, front, campaign, task } = await setup();
    const c = await campaign((await front()).id);
    assert.equal(c.tasks_inherit_priority, false);
    const on = (await req('PATCH', `/campaigns/${c.id}`, { version: c.version, tasks_inherit_priority: true })).body;
    assert.equal(on.tasks_inherit_priority, true);
    assert.equal(on.tasks_inherit_dates, false);
    const dated = (await req('PATCH', `/campaigns/${c.id}`, { version: on.version, tasks_inherit_dates: true })).body;
    assert.equal(dated.tasks_inherit_dates, true);
    const t = await task({ campaign_id: c.id, priority_inherit: true, due_on: '2026-12-24', repeat: '1w' });
    assert.equal(t.priority_inherit, true);
    await req('PATCH', `/tasks/${t.id}`, { version: t.version, status: 'done' });
    const next = (await req('GET', '/tasks')).body.find((x: any) => x.id !== t.id);
    assert.equal(next.priority_inherit, true);
  });
});

describe('schedules', () => {
  test('a task can be scheduled for several dates and ranges; scheduled_on is the next one', async () => {
    const { req, task } = await setup();
    const made = await task({ schedule: ['2027-01-10', '2026-12-20', '2026-12-27..2026-12-29', '2027-W06'] });
    assert.deepEqual(made.schedule, ['2026-12-20', '2026-12-27..2026-12-29', '2027-01-10', '2027-W06']);
    assert.equal(made.scheduled_on, '2026-12-27');
    assert.equal((await req('POST', '/tasks', { title: 'x', schedule: ['2027-03-07..2027-03-03'] })).status, 400);
    assert.equal((await req('POST', '/tasks', { title: 'x', schedule: ['soon'] })).status, 400);
    const one = (await req('PATCH', `/tasks/${made.id}`, { version: made.version, scheduled_on: '2027-02' })).body;
    assert.deepEqual([one.schedule, one.scheduled_on], [['2027-02'], '2027-02']);
    const none = (await req('PATCH', `/tasks/${made.id}`, { version: one.version, schedule: [] })).body;
    assert.deepEqual([none.schedule, none.scheduled_on], [[], null]);
  });

  test('the schedule view lists each entry on its first day; repeats move every entry', async () => {
    const { req, task } = await setup();
    const t = await task({ schedule: ['2026-12-24', '2026-12-26..2026-12-28'], due_on: '2026-12-28', repeat: '1w' });
    const days = (await req('GET', '/schedule?from=2026-12-20&to=2027-01-10')).body.items
      .filter((i: any) => i.kind === 'scheduled_task' && i.task.id === t.id).map((i: any) => i.on);
    assert.deepEqual(days, ['2026-12-24', '2026-12-26']);
    await req('PATCH', `/tasks/${t.id}`, { version: t.version, status: 'done' });
    const next = (await req('GET', '/tasks')).body.find((x: any) => x.id !== t.id);
    assert.deepEqual(next.schedule, ['2026-12-31', '2027-01-02..2027-01-04']);
  });

  test('monthly repeats keep every scheduled day on its calendar day', async () => {
    const { req, clock, task } = await setup();
    clock.set('2027-01-20T18:00:00.000Z');
    const t = await task({ schedule: ['2027-01-31', '2027-02-15'], due_on: '2027-01-31', repeat: '1m' });
    await req('PATCH', `/tasks/${t.id}`, { version: t.version, status: 'done' });
    const next = (await req('GET', '/tasks')).body.find((x: any) => x.id !== t.id);
    assert.deepEqual(next.schedule, ['2027-02-28', '2027-03-15']);
  });
});

describe('sensitive', () => {
  test('a task waits on its blockers; loops and self-links are refused', async () => {
    const { req, front, campaign, task } = await setup();
    const c = await campaign((await front()).id);
    const a = await task({ title: 'a' });
    const b = await task({ campaign_id: c.id, title: 'b', blocked_by: [a.id] });
    assert.equal(b.blocked, true);
    assert.equal((await req('GET', `/campaigns/${c.id}`)).body.active_task_count, 0);
    assert.equal((await req('PATCH', `/tasks/${a.id}`, { version: a.version, blocked_by: [b.id] })).status, 400);
    assert.equal((await req('PATCH', `/tasks/${a.id}`, { version: a.version, related: [a.id] })).status, 400);
    const linked = (await req('PATCH', `/tasks/${a.id}`, { version: a.version, related: [b.id] })).body;
    assert.deepEqual(linked.related, [b.id]);
    await req('PATCH', `/tasks/${a.id}`, { version: linked.version, status: 'done' });
    assert.equal((await req('GET', `/tasks/${b.id}`)).body.blocked, false);
    assert.equal((await req('GET', `/campaigns/${c.id}`)).body.active_task_count, 1);
  });

  test('a campaign blocked by an open task is dormant until it is done', async () => {
    const { req, front, campaign, task } = await setup();
    const c = await campaign((await front()).id);
    await task({ campaign_id: c.id, title: 'inside' });
    const gate = await task({ title: 'gate' });
    const blocked = (await req('PATCH', `/campaigns/${c.id}`, { version: c.version, blocked_by: [gate.id] })).body;
    assert.deepEqual([blocked.blocked, blocked.dormant, blocked.active_task_count], [true, true, 0]);
    await req('PATCH', `/tasks/${gate.id}`, { version: gate.version, status: 'done' });
    const after = (await req('GET', `/campaigns/${c.id}`)).body;
    assert.deepEqual([after.blocked, after.dormant, after.active_task_count], [false, false, 1]);
    assert.equal((await req('PATCH', `/campaigns/${c.id}`, { version: after.version, blocked_by: ['01ARZ3NDEKTSV4RRFFQ69G5FAV'] })).status, 400);
  });

  test('a link to a deleted task does not stop later edits', async () => {
    const { req, task } = await setup();
    const gone = await task({ title: 'gone' });
    const other = await task({ title: 'other' });
    const t = await task({ related: [gone.id] });
    await req('PATCH', `/tasks/${gone.id}`, { version: gone.version, deleted: true });
    const res = await req('PATCH', `/tasks/${t.id}`, { version: t.version, related: [gone.id, other.id] });
    assert.equal(res.status, 200);
  });

  test('a repeat keeps only the blockers still open', async () => {
    const { req, task } = await setup();
    const open = await task({ title: 'open' });
    const done = await task({ title: 'done' });
    const t = await task({ due_on: '2026-12-24', repeat: '1w', blocked_by: [open.id, done.id], related: [done.id] });
    await req('PATCH', `/tasks/${done.id}`, { version: done.version, status: 'done' });
    await req('PATCH', `/tasks/${t.id}`, { version: t.version, status: 'done' });
    const next = (await req('GET', '/tasks')).body.find((x: any) => x.id !== t.id && x.repeat);
    assert.deepEqual([next.blocked_by, next.related], [[open.id], [done.id]]);
  });

  test('subtasks can be due; repeats move their dates with the task', async () => {
    const { req, task } = await setup();
    const t = await task({
      due_on: '2026-12-24', repeat: '1w',
      checklist: [{ text: 'a', done: false, due_on: '2026-12-22' }, { text: 'b', done: false, due_on: '2026-W52' }, { text: 'c', done: false }],
    });
    assert.equal(t.checklist[0].due_on, '2026-12-22');
    assert.equal((await req('PATCH', `/tasks/${t.id}`, { version: t.version, checklist: [{ text: 'a', done: false, due_on: 'soon' }] })).status, 400);
    await req('PATCH', `/tasks/${t.id}`, { version: t.version, status: 'done' });
    const next = (await req('GET', '/tasks')).body.find((x: any) => x.id !== t.id && x.repeat);
    assert.deepEqual(next.checklist.map((i: any) => i.due_on), ['2026-12-29', '2026-W53', undefined]);
  });

  test('tasks, subtasks and work logs can be marked sensitive; repeats keep it', async () => {
    const { req, task } = await setup();
    const t = await task({ sensitive: true, due_on: '2026-12-24', repeat: '1w', checklist: [{ text: 'a', done: false, sensitive: true }] });
    assert.equal(t.sensitive, true);
    assert.equal(t.checklist[0].sensitive, true);
    assert.equal((await task()).sensitive, false);
    await req('PATCH', `/tasks/${t.id}`, { version: t.version, status: 'done' });
    const next = (await req('GET', '/tasks')).body.find((x: any) => x.id !== t.id && x.repeat);
    assert.deepEqual([next.sensitive, next.checklist[0].sensitive], [true, true]);
    const log = (await req('POST', '/work-logs', { note: 'private', sensitive: true })).body;
    assert.equal(log.sensitive, true);
    const off = (await req('PATCH', `/work-logs/${log.id}`, { version: log.version, sensitive: false })).body;
    assert.equal(off.sensitive, false);
  });
});

describe('journal entries', () => {
  test('a work log without a campaign is a journal entry; it can be moved onto a campaign and back', async () => {
    const { req, front, campaign } = await setup();
    const made = await req('POST', '/work-logs', { note: 'quiet day, read a lot' });
    assert.equal(made.status, 201);
    assert.equal(made.body.campaign_id, null);
    const c = await campaign((await front()).id);
    const moved = (await req('PATCH', `/work-logs/${made.body.id}`, { version: made.body.version, campaign_id: c.id })).body;
    assert.equal(moved.campaign_id, c.id);
    assert.equal((await req('PATCH', `/work-logs/${made.body.id}`, { version: moved.version, campaign_id: null, minutes: 30 })).status, 400);
    const back = (await req('PATCH', `/work-logs/${made.body.id}`, { version: moved.version, campaign_id: null })).body;
    assert.equal(back.campaign_id, null);
    assert.equal((await req('POST', '/work-logs', { note: 'x', minutes: 20 })).status, 400);
    assert.equal((await req('POST', '/work-logs', {})).status, 400);
    assert.equal((await req('PATCH', `/work-logs/${made.body.id}`, { version: back.version, note: null })).status, 400);
    const items = (await req('GET', '/schedule')).body.items.filter((i: any) => i.kind === 'work_log');
    assert.deepEqual(items.map((i: any) => [i.work_log.id, i.campaign_name, i.front_id]), [[made.body.id, null, null]]);
  });
});

describe('finishing after the fact', () => {
  test('completed_on backdates a finish to midday that day; future days and unfinished things are refused', async () => {
    const { req, front, campaign, task } = await setup();
    const t = await task();
    assert.equal((await req('PATCH', `/tasks/${t.id}`, { version: t.version, completed_on: '2026-12-20' })).status, 400);
    assert.equal((await req('PATCH', `/tasks/${t.id}`, { version: t.version, status: 'done', completed_on: '2026-12-30' })).status, 400);
    const done = (await req('PATCH', `/tasks/${t.id}`, { version: t.version, status: 'done', completed_on: '2026-12-20' })).body;
    assert.equal(done.completed_at, '2026-12-20T20:00:00.000Z');
    const moved = (await req('PATCH', `/tasks/${t.id}`, { version: done.version, completed_on: '2026-12-21' })).body;
    assert.equal(moved.completed_at, '2026-12-21T20:00:00.000Z');
    const c = await campaign((await front()).id);
    const finished = (await req('PATCH', `/campaigns/${c.id}`, { version: c.version, status: 'done', completed_on: '2026-11-01' })).body;
    assert.equal(finished.completed_at, '2026-11-01T19:00:00.000Z');
  });

  test('the schedule shows a finish on the day it was finished, not the day it was ticked', async () => {
    const { req, task } = await setup();
    const t = await task();
    await req('PATCH', `/tasks/${t.id}`, { version: t.version, status: 'done', completed_on: '2026-12-10' });
    const items = (await req('GET', '/schedule?from=2026-12-01&to=2026-12-31')).body.items
      .filter((i: any) => i.kind === 'event' && i.event.entity_id === t.id && i.event.action === 'status_changed');
    assert.deepEqual(items.map((i: any) => i.at), ['2026-12-10T20:00:00.000Z']);
  });

  test('a task repeating from done counts from the day it was finished', async () => {
    const { req, task } = await setup();
    const t = await task({ due_on: '2026-12-18', repeat: '1w', repeat_from: 'done' });
    await req('PATCH', `/tasks/${t.id}`, { version: t.version, status: 'done', completed_on: '2026-12-20' });
    const next = (await req('GET', '/tasks')).body.find((x: any) => x.id !== t.id);
    assert.equal(next.due_on, '2026-12-27');
  });
});

describe('fuzzy dates', () => {
  test('a scheduled date wakes one period early, a week for days and weeks', () => {
    assert.deepEqual(['2027-04-15', '2027-W14', '2027-04', '2027-Q2', '2028'].map(wakeOn),
      ['2027-04-08', '2027-03-29', '2027-03-01', '2027-01-01', '2027-01-01']);
  });

  test('tasks scheduled far off are deferred: they leave the active count and set wakes_on', async () => {
    const { req, front, campaign, task } = await setup();
    const c = await campaign((await front()).id, { kind: 'ongoing' });
    await task({ campaign_id: c.id, scheduled_on: '2027-04' });
    await task({ campaign_id: c.id, scheduled_on: '2027-Q3' });
    const sleeping = (await req('GET', `/campaigns/${c.id}`)).body;
    assert.deepEqual([sleeping.open_task_count, sleeping.active_task_count, sleeping.wakes_on], [2, 0, '2027-03-01']);
    await task({ campaign_id: c.id, scheduled_on: '2026-12-28' });
    await task({ campaign_id: c.id, due_on: '2027-Q4' });
    const awake = (await req('GET', `/campaigns/${c.id}`)).body;
    assert.deepEqual([awake.open_task_count, awake.active_task_count, awake.wakes_on], [4, 2, '2027-03-01']);
    const later = (await req('PATCH', `/campaigns/${c.id}`, { version: awake.version, scheduled_on: '2027-Q3' })).body;
    assert.deepEqual([later.active_task_count, later.wakes_on], [0, '2027-04-01']);
  });

  test('any precision is stored as given; impossible dates are rejected', async () => {
    const { req, front, campaign, task } = await setup();
    const c = await campaign((await front()).id, { due_on: '2027-Q2', scheduled_on: '2027-04' });
    assert.equal(c.due_on, '2027-Q2');
    assert.equal(c.scheduled_on, '2027-04');
    for (const value of ['2027', '2027-W04', '2027-04-15']) {
      assert.equal((await task({ due_on: value })).due_on, value);
    }
    assert.equal((await req('POST', '/tasks', { title: 'x', due_on: '2027-02-30' })).status, 400);
    assert.equal((await req('POST', '/tasks', { title: 'x', due_on: '2027-W53' })).status, 400);
    assert.equal((await req('POST', '/tasks', { title: 'x', due_on: 'april' })).status, 400);
  });

  test('schedule puts fuzzy scheduled dates on their first day, fuzzy due on their last', async () => {
    const { req, front, campaign, task } = await setup();
    const f = await front();
    await task({ title: 'December thing', scheduled_on: '2026-12' });
    await campaign(f.id, { name: 'Year end', due_on: '2026-W52' });
    const items = (await req('GET', '/schedule?from=2026-11-25&to=2027-01-10')).body.items;
    assert.equal(items.find((i: any) => i.kind === 'scheduled_task').on, '2026-12-01');
    assert.equal(items.find((i: any) => i.kind === 'campaign_due').on, '2026-12-27');
  });

  test("today's view includes tasks whose fuzzy scheduled period has started", async () => {
    const { req, task } = await setup();
    await task({ title: 'this month', scheduled_on: '2026-12' });
    await task({ title: 'next year', scheduled_on: '2027' });
    const titles = (await req('GET', '/tasks?view=today')).body.map((t: any) => t.title);
    assert.deepEqual(titles, ['this month']);
  });
});

describe('repeating tasks', () => {
  const done = (req: any, t: any) => req('PATCH', `/tasks/${t.id}`, { version: t.version, status: 'done' });
  const open = async (req: any) => (await req('GET', '/tasks')).body.filter((t: any) => t.status === 'todo');

  test('done makes the next one with dates moved on and the checklist unticked', async () => {
    const { req, task } = await setup();
    const t = await task({ title: 'Pay rent', repeat: '1m', due_on: '2027-01-31', scheduled_on: '2027-01-25', checklist: [{ text: 'a', done: true }] });
    assert.equal(t.repeat_from, 'due');
    assert.equal((await done(req, t)).status, 200);
    const [next] = await open(req);
    assert.equal(next.title, 'Pay rent');
    assert.equal(next.due_on, '2027-02-28');
    assert.equal(next.scheduled_on, '2027-02-25');
    assert.equal(next.repeat, '1m');
    assert.deepEqual(next.checklist, [{ text: 'a', done: false }]);
  });

  test('fuzzy dates move by whole periods; late ticks skip periods already gone', async () => {
    const { req, task } = await setup();
    await done(req, await task({ title: 'monthly', repeat: '1m', due_on: '2027-04' }));
    await done(req, await task({ title: 'weekly late', repeat: '1w', due_on: '2026-11-02' }));
    const byTitle = Object.fromEntries((await open(req)).map((t: any) => [t.title, t.due_on]));
    assert.equal(byTitle.monthly, '2027-05');
    assert.equal(byTitle['weekly late'], '2026-12-28');
  });

  test('from done counts from today; no dates schedules it one interval out', async () => {
    const { req, task } = await setup();
    await done(req, await task({ title: 'haircut', repeat: '6w', repeat_from: 'done', due_on: '2026-11-01' }));
    await done(req, await task({ title: 'undated', repeat: '2d' }));
    const byTitle = Object.fromEntries((await open(req)).map((t: any) => [t.title, t]));
    assert.equal(byTitle.haircut.due_on, '2027-02-03');
    assert.equal(byTitle.undated.scheduled_on, '2026-12-25');
    assert.equal(byTitle.undated.due_on, null);
  });

  test('re-ticking after the copy was edited does not make a second one', async () => {
    const { req, task } = await setup();
    const t = (await done(req, await task({ repeat: '1d', due_on: '2026-12-23' }))).body;
    const [copy] = await open(req);
    await req('PATCH', `/tasks/${copy.id}`, { version: copy.version, title: 'edited' });
    const back = (await req('PATCH', `/tasks/${t.id}`, { version: t.version, status: 'todo' })).body;
    await done(req, back);
    const todos = await open(req);
    assert.deepEqual(todos.map((x: any) => x.title), ['edited']);
  });

  test('un-ticking takes back an untouched next copy', async () => {
    const { req, task } = await setup();
    const t = (await done(req, await task({ repeat: '1d', due_on: '2026-12-23' }))).body;
    assert.equal((await open(req)).length, 1);
    await req('PATCH', `/tasks/${t.id}`, { version: t.version, status: 'todo' });
    const todos = await open(req);
    assert.equal(todos.length, 1);
    assert.equal(todos[0].id, t.id);
  });

  test('bad repeat rules are rejected', async () => {
    const { req } = await setup();
    for (const repeat of ['0d', '2x', '100d', 'weekly']) {
      assert.equal((await req('POST', '/tasks', { title: 'x', repeat })).status, 400);
    }
  });
});

describe('resume timer', () => {
  test('restarts the last timed log as if never stopped', async () => {
    const { req, clock, front, campaign } = await setup();
    const c = await campaign((await front()).id);
    await req('POST', '/timer/start', { campaign_id: c.id });
    clock.advance(30);
    const { stopped } = (await req('POST', '/timer/stop')).body;
    assert.equal((await req('GET', '/timer')).body.resumable.id, stopped.id);
    clock.advance(5);
    const res = await req('POST', '/timer/resume');
    assert.equal(res.status, 200);
    assert.equal(res.body.running.log.id, stopped.id);
    assert.equal(res.body.running.log.ended_at, null);
    assert.equal((await req('GET', '/timer')).body.resumable, null);
    assert.equal((await req('POST', '/timer/resume')).status, 400);
    clock.advance(10);
    assert.equal((await req('POST', '/timer/stop')).body.stopped.minutes, 45);
  });

  test('nothing to resume is a 400', async () => {
    const { req } = await setup();
    assert.equal((await req('GET', '/timer')).body.resumable, null);
    assert.equal((await req('POST', '/timer/resume')).status, 400);
  });
});

describe('settings', () => {
  test('defaults, then patch; bad zones and folders are refused', async () => {
    const { req } = await setup();
    const s = (await req('GET', '/settings')).body;
    assert.equal(s.timezone, TZ);
    assert.equal(s.backup_dir, null);
    assert.equal(s.backup_keep, 14);
    assert.equal(s.backup_time, '03:00');
    const patched = (await req('PATCH', '/settings', { timezone: 'Europe/Paris', backup_keep: 3, backup_time: '04:30' })).body;
    assert.equal(patched.timezone, 'Europe/Paris');
    assert.equal((await req('GET', '/health')).body.timezone, 'Europe/Paris');
    assert.equal((await req('PATCH', '/settings', { timezone: 'Mars/Olympus' })).status, 400);
    assert.equal((await req('PATCH', '/settings', { backup_dir: 'relative/path' })).status, 400);
    assert.equal((await req('PATCH', '/settings', { backup_dir: '/no/such/folder/here' })).status, 400);
    assert.equal((await req('PATCH', '/settings', { backup_time: '25:00' })).status, 400);
  });

  test('backups land in the folder, old ones are pruned, and the nightly check runs once a day', async () => {
    const { req, clock, db } = await setup();
    const dir = mkdtempSync(join(tmpdir(), 'renaissance-test-'));
    try {
      assert.equal((await req('POST', '/backups')).status, 400);
      await req('PATCH', '/settings', { backup_dir: dir, backup_keep: 2 });
      for (let i = 0; i < 3; i++) {
        const s = (await req('POST', '/backups')).body;
        assert.equal(s.backup_last_error, null);
        assert.ok(existsSync(s.backup_last_file));
        assert.equal(statSync(s.backup_last_file).mode & 0o777, 0o600);
        clock.advance(1);
      }
      assert.equal(readdirSync(dir).length, 2);
      const service = new Service(db, { timezone: TZ, clock });
      assert.equal(service.backupDue(), false);
      clock.advance(24 * 60);
      assert.equal(service.backupDue(), true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('encrypted backups', () => {
  test('a made key encrypts backups that only its secret opens', async () => {
    const { req } = await setup();
    const dir = mkdtempSync(join(tmpdir(), 'renaissance-test-'));
    try {
      assert.equal((await req('PATCH', '/settings', { backup_recipient: 'nope' })).status, 400);
      assert.equal((await req('PATCH', '/settings', { backup_recipient: 'age1pq1' + 'q'.repeat(80) })).status, 400);
      assert.equal((await req('PATCH', '/settings', { backup_recipient: '  ' })).body.backup_recipient, null);
      const { identity, settings } = (await req('POST', '/backups/key')).body;
      assert.match(identity, /^AGE-SECRET-KEY-1/);
      assert.match(settings.backup_recipient, /^age1/);
      await req('PATCH', '/settings', { backup_dir: dir });
      const s = (await req('POST', '/backups')).body;
      assert.equal(s.backup_last_error, null);
      assert.match(s.backup_last_file, /\.db\.age$/);
      const sealed = readFileSync(s.backup_last_file);
      assert.notEqual(sealed.subarray(0, 15).toString(), 'SQLite format 3');
      const d = new Decrypter();
      d.addIdentity(identity);
      const plain = await d.decrypt(sealed);
      assert.equal(Buffer.from(plain.subarray(0, 15)).toString(), 'SQLite format 3');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('files', () => {
  test('the database is readable by its owner only; a damaged copy fails the check', () => {
    const dir = mkdtempSync(join(tmpdir(), 'renaissance-test-'));
    try {
      const path = join(dir, 'r.db');
      writeFileSync(path, '');
      chmodSync(path, 0o644);
      const db = openDb(path);
      db.close();
      assert.equal(statSync(path).mode & 0o777, 0o600);
      checkIntegrity(path);
      const bad = join(dir, 'bad.db');
      writeFileSync(bad, 'SQLite format 3\0' + 'x'.repeat(5000));
      assert.throws(() => checkIntegrity(bad));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('client scopes', () => {
  test('a data client reaches data but not settings, backups or clients', async () => {
    const { req, app } = await setup();
    const made = (await req('POST', '/clients', { name: 'bulk' })).body;
    assert.equal(made.client.scope, 'data');
    const as = (method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object) =>
      app.inject({ method, url, payload, headers: { authorization: `Bearer ${made.token}` } });
    assert.equal((await as('GET', '/fronts')).statusCode, 200);
    assert.equal((await as('POST', '/tasks', { title: 'x' })).statusCode, 201);
    for (const [method, url, body] of [['GET', '/settings'], ['PATCH', '/settings', { backup_keep: 3 }], ['POST', '/backups'], ['POST', '/backups/key'], ['GET', '/clients'], ['POST', '/clients', { name: 'more' }]] as const) {
      const res = await as(method, url, body);
      assert.equal(res.statusCode, 403, `${method} ${url}`);
      assert.equal(res.json().error.code, 'forbidden');
    }
    const me = (await req('GET', '/clients')).body.find((c: any) => c.current);
    assert.equal((await as('PATCH', `/clients/${made.client.id}`, { scope: 'full' })).statusCode, 403);
    assert.equal((await as('POST', `/clients/${me.id}/token`)).statusCode, 403);
    assert.equal((await req('PATCH', `/clients/${me.id}`, { scope: 'data' })).status, 400);
    assert.equal((await req('PATCH', `/clients/${made.client.id}`, { scope: 'full' })).body.scope, 'full');
    assert.equal((await as('GET', '/settings')).statusCode, 200);
  });
});

describe('spec', () => {
  test('every settings operation answers 403 to a data client', async () => {
    const { req, app } = await setup();
    const { token } = (await req('POST', '/clients', { name: 'bulk' })).body;
    const spec = parseYaml(readFileSync(join(import.meta.dirname, '../../api/openapi.yaml'), 'utf8'));
    const bodies: Record<string, object> = { updateSettings: { backup_keep: 3 }, createClient: { name: 'zz' }, updateClient: { revoked: false } };
    let checked = 0;
    for (const [path, item] of Object.entries<any>(spec.paths)) {
      for (const [method, op] of Object.entries<any>(item)) {
        if (!op?.tags?.includes('settings')) continue;
        const res = await app.inject({
          method: method.toUpperCase() as 'GET', url: path.replace('{id}', '01ARZ3NDEKTSV4RRFFQ69G5FAV'),
          payload: bodies[op.operationId], headers: { authorization: `Bearer ${token}` },
        });
        assert.equal(res.statusCode, 403, `${op.operationId}`);
        checked++;
      }
    }
    assert.ok(checked >= 8);
  });
});

describe('clients', () => {
  test('list, create, rotate, revoke; never revoke yourself', async () => {
    const { req, app } = await setup();
    const list = (await req('GET', '/clients')).body;
    assert.deepEqual(list.map((c: any) => [c.name, c.current]), [['test', true], ['phone', false]]);
    const made = await req('POST', '/clients', { name: 'light-phone' });
    assert.equal(made.status, 201);
    const use = (token: string) => app.inject({ method: 'GET', url: '/fronts', headers: { authorization: `Bearer ${token}` } });
    assert.equal((await use(made.body.token)).statusCode, 200);
    assert.equal((await req('POST', '/clients', { name: 'light-phone' })).status, 400);
    const rotated = (await req('POST', `/clients/${made.body.client.id}/token`)).body;
    assert.equal((await use(made.body.token)).statusCode, 401);
    assert.equal((await use(rotated.token)).statusCode, 200);
    const revoked = (await req('PATCH', `/clients/${made.body.client.id}`, { revoked: true })).body;
    assert.ok(revoked.revoked_at);
    assert.equal((await use(rotated.token)).statusCode, 401);
    assert.equal((await req('PATCH', `/clients/${list[0].id}`, { revoked: true })).status, 400);
  });
});

describe('habits', () => {
  test('create, check days, uncheck; no future days; checks touch the front', async () => {
    const { req, clock, front, campaign } = await setup();
    const f = await front();
    const c = await campaign(f.id, { kind: 'ongoing' });
    const made = await req('POST', '/habits', { campaign_id: c.id, name: 'Skincare', per_week: 5 });
    assert.equal(made.status, 201);
    assert.equal(made.body.status, 'active');
    assert.deepEqual(made.body.checks, []);
    const h = made.body;
    clock.advance(5);
    await req('PUT', `/habits/${h.id}/checks/2026-12-22`);
    const checked = (await req('PUT', `/habits/${h.id}/checks/2026-12-23`)).body;
    assert.deepEqual(checked.checks, ['2026-12-23', '2026-12-22']);
    assert.equal((await req('PUT', `/habits/${h.id}/checks/2026-12-23`)).status, 200);
    assert.equal((await req('PUT', `/habits/${h.id}/checks/2026-12-24`)).status, 400);
    assert.ok((await req('GET', `/fronts/${f.id}`)).body.last_touched_at > f.last_touched_at || f.last_touched_at === null);
    const unchecked = (await req('DELETE', `/habits/${h.id}/checks/2026-12-22`)).body;
    assert.deepEqual(unchecked.checks, ['2026-12-23']);
  });

  test('skipping replaces a check and the other way round; each delete clears only its own kind', async () => {
    const { req, clock, front, campaign } = await setup();
    const c = await campaign((await front()).id, { kind: 'ongoing' });
    const h = (await req('POST', '/habits', { campaign_id: c.id, name: 'Run', per_week: 3 })).body;
    clock.advance(5);
    await req('PUT', `/habits/${h.id}/checks/2026-12-22`);
    const skipped = (await req('PUT', `/habits/${h.id}/skips/2026-12-22`)).body;
    assert.deepEqual(skipped.checks, []);
    assert.deepEqual(skipped.skips, ['2026-12-22']);
    assert.equal((await req('PUT', `/habits/${h.id}/skips/2026-12-22`)).status, 200);
    assert.deepEqual((await req('DELETE', `/habits/${h.id}/checks/2026-12-22`)).body.skips, ['2026-12-22']);
    const done = (await req('PUT', `/habits/${h.id}/checks/2026-12-22`)).body;
    assert.deepEqual([done.checks, done.skips], [['2026-12-22'], []]);
    assert.deepEqual((await req('DELETE', `/habits/${h.id}/skips/2026-12-22`)).body.checks, ['2026-12-22']);
    await req('PUT', `/habits/${h.id}/skips/2026-12-23`);
    const cleared = (await req('DELETE', `/habits/${h.id}/skips/2026-12-23`)).body;
    assert.deepEqual(cleared.skips, []);
  });

  test('active habits count on the campaign; deleting the campaign takes them, restoring brings them back', async () => {
    const { req, front, campaign } = await setup();
    const c = await campaign((await front()).id, { kind: 'ongoing' });
    const h = (await req('POST', '/habits', { campaign_id: c.id, name: 'Stretch' })).body;
    assert.equal(h.per_week, 7);
    assert.equal((await req('GET', `/campaigns/${c.id}`)).body.active_habit_count, 1);
    const paused = (await req('PATCH', `/habits/${h.id}`, { version: h.version, status: 'paused' })).body;
    assert.equal((await req('GET', `/campaigns/${c.id}`)).body.active_habit_count, 0);
    assert.equal((await req('GET', '/habits?status=active')).body.length, 0);
    const current = (await req('GET', `/campaigns/${c.id}`)).body;
    const gone = (await req('PATCH', `/campaigns/${c.id}`, { version: current.version, deleted: true })).body;
    assert.equal((await req('GET', '/habits')).body.length, 0);
    await req('PATCH', `/campaigns/${c.id}`, { version: gone.version, deleted: false });
    const back = (await req('GET', '/habits')).body;
    assert.equal(back.length, 1);
    assert.equal(back[0].status, paused.status);
  });
});

describe('counters', () => {
  test('logs with an amount count toward a counter; yearly counters keep earlier years as history', async () => {
    const { req, front, campaign } = await setup();
    const c = await campaign((await front()).id, { kind: 'ongoing' });
    const made = await req('POST', '/counters', { campaign_id: c.id, name: 'books', target: 12, period: 'year' });
    assert.equal(made.status, 201);
    const n = made.body;
    assert.equal(n.progress, 0);
    await req('POST', '/work-logs', { campaign_id: c.id, counter_id: n.id, amount: 1, note: 'Dune' });
    await req('POST', '/work-logs', { campaign_id: c.id, counter_id: n.id, amount: 2, worked_on: '2026-03-01' });
    await req('POST', '/work-logs', { campaign_id: c.id, counter_id: n.id, amount: 1, worked_on: '2025-06-01' });
    const counter = (await req('GET', `/counters?campaign_id=${c.id}`)).body[0];
    assert.equal(counter.progress, 3);
    assert.deepEqual(counter.history, [{ period: '2025', total: 1 }]);
    const campaignCounters = (await req('GET', `/campaigns/${c.id}`)).body.counters;
    assert.equal(campaignCounters[0].progress, 3);
    const logs = (await req('GET', `/work-logs?campaign_id=${c.id}`)).body;
    assert.equal(logs.find((l: any) => l.note === 'Dune').counter_name, 'books');
  });

  test('amount needs a counter of the same campaign; deleting the counter stops counting', async () => {
    const { req, front, campaign } = await setup();
    const f = await front();
    const c = await campaign(f.id);
    const other = await campaign(f.id, { name: 'Other' });
    const n = (await req('POST', '/counters', { campaign_id: c.id, name: 'km' })).body;
    assert.equal((await req('POST', '/work-logs', { campaign_id: c.id, amount: 3 })).status, 400);
    assert.equal((await req('POST', '/work-logs', { campaign_id: c.id, counter_id: n.id })).status, 400);
    assert.equal((await req('POST', '/work-logs', { campaign_id: other.id, counter_id: n.id, amount: 3 })).status, 400);
    const log = (await req('POST', '/work-logs', { campaign_id: c.id, counter_id: n.id, amount: 5 })).body;
    assert.equal((await req('PATCH', `/work-logs/${log.id}`, { version: log.version, campaign_id: other.id })).status, 400);
    const gone = (await req('PATCH', `/counters/${n.id}`, { version: n.version, deleted: true })).body;
    assert.ok(gone.deleted_at);
    assert.equal((await req('GET', `/counters?campaign_id=${c.id}`)).body.length, 0);
    assert.equal((await req('GET', `/work-logs?campaign_id=${c.id}`)).body[0].counter_name, null);
  });
});

describe('time counters', () => {
  test('add up the minutes of every log of the campaign, per week or over the last N days', async () => {
    const { req, front, campaign } = await setup();
    const c = await campaign((await front()).id, { kind: 'ongoing' });
    const weekly = (await req('POST', '/counters', { campaign_id: c.id, name: 'guitar', measure: 'time', target: 120, period: 'week' })).body;
    const rolling = (await req('POST', '/counters', { campaign_id: c.id, name: 'guitar', measure: 'time', target: 120, period: 'rolling', window_days: 14 })).body;
    assert.equal(rolling.window_days, 14);
    // today is wed 2026-12-23
    await req('POST', '/work-logs', { campaign_id: c.id, minutes: 30 });
    await req('POST', '/work-logs', { campaign_id: c.id, minutes: 20, worked_on: '2026-12-21' });
    await req('POST', '/work-logs', { campaign_id: c.id, minutes: 40, worked_on: '2026-12-15' });
    await req('POST', '/work-logs', { campaign_id: c.id, minutes: 60, worked_on: '2026-12-01' });
    const byId = Object.fromEntries((await req('GET', `/counters?campaign_id=${c.id}`)).body.map((x: any) => [x.id, x]));
    assert.equal(byId[weekly.id].progress, 50);
    assert.deepEqual(byId[weekly.id].history.map((h: any) => h.period), ['2026-W51', '2026-W49']);
    assert.equal(byId[rolling.id].progress, 90);
  });

  test('rolling needs days; logs cannot name a time counter; window clears when leaving rolling', async () => {
    const { req, front, campaign } = await setup();
    const c = await campaign((await front()).id);
    assert.equal((await req('POST', '/counters', { campaign_id: c.id, name: 'x', period: 'rolling' })).status, 400);
    const t = (await req('POST', '/counters', { campaign_id: c.id, name: 'x', measure: 'time', period: 'rolling', window_days: 7 })).body;
    assert.equal((await req('POST', '/work-logs', { campaign_id: c.id, counter_id: t.id, amount: 1 })).status, 400);
    const weekly = (await req('PATCH', `/counters/${t.id}`, { version: t.version, period: 'week' })).body;
    assert.equal(weekly.window_days, null);
  });
});
