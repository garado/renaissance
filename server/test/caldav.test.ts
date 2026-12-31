import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { buildApp } from '../src/app.ts';
import { createClient } from '../src/auth.ts';
import { openDb } from '../src/db.ts';
import { TZ, testClock } from './helpers.ts';

type Item = { etag: string; body: string };

function fakeCalDav() {
  const items = new Map<string, Item>();
  let n = 0;
  let down = false;
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const server: Server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      if (down) return res.writeHead(503).end();
      const path = req.url!;
      const item = items.get(path);
      if (req.method === 'REPORT') {
        const xml = [...items].map(([href, it]) =>
          `<d:response><d:href>${href}</d:href><d:propstat><d:prop><d:getetag>${esc(it.etag)}</d:getetag><cal:calendar-data>${esc(it.body)}</cal:calendar-data></d:prop></d:propstat></d:response>`).join('');
        return res.writeHead(207, { 'content-type': 'application/xml' })
          .end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav">${xml}</d:multistatus>`);
      }
      if (req.method === 'GET') {
        if (!item) return res.writeHead(404).end();
        return res.writeHead(200, { etag: item.etag }).end(item.body);
      }
      if (req.method === 'PUT') {
        if (req.headers['if-none-match'] === '*' && item) return res.writeHead(412).end();
        if (req.headers['if-match'] && req.headers['if-match'] !== item?.etag) return res.writeHead(412).end();
        items.set(path, { etag: `"${++n}"`, body });
        return res.writeHead(item ? 204 : 201).end();
      }
      if (req.method === 'DELETE') {
        if (!item) return res.writeHead(404).end();
        if (req.headers['if-match'] !== item.etag) return res.writeHead(412).end();
        items.delete(path);
        return res.writeHead(204).end();
      }
      res.writeHead(405).end();
    });
  });
  return { server, items, setDown: (v: boolean) => { down = v; } };
}

const fake = fakeCalDav();
let url = '';
before(async () => {
  await new Promise<void>((r) => fake.server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(fake.server.address() as { port: number }).port}/cal/`;
});
after(() => fake.server.close());

async function setup(withCaldav = true) {
  fake.items.clear();
  const db = openDb(':memory:');
  const { token } = createClient(db, 'test');
  const app = await buildApp({ db, timezone: TZ, clock: testClock(), caldav: withCaldav ? { url, user: 'me', password: 'pw' } : null });
  return async (method: string, path: string, body?: unknown) => {
    const res = await app.inject({ method: method as 'GET', url: path, payload: body as object, headers: { authorization: `Bearer ${token}` } });
    return { status: res.statusCode, body: res.body ? res.json() : undefined };
  };
}

const ID = '01KDP0000000000000000000AA';

describe('calendar events', () => {
  test('without a calendar server the list says so and writes are refused', async () => {
    const req = await setup(false);
    assert.deepEqual((await req('GET', '/calendar-events?from=2026-12-01&to=2026-12-31')).body, { configured: false, events: [] });
    assert.equal((await req('POST', '/calendar-events', { title: 'x', all_day: true, start: '2026-12-24', end: '2026-12-24' })).status, 400);
  });

  test('settings set up the calendar, hide the password, and win over the env', async () => {
    const req = await setup(false);
    const set = (await req('PATCH', '/settings', { caldav_url: url, caldav_user: 'me', caldav_password: 'pw' })).body;
    assert.deepEqual([set.caldav_url, set.caldav_user, set.caldav_password_set, set.caldav_password], [url, 'me', true, undefined]);
    assert.equal((await req('GET', '/calendar-events?from=2026-12-01&to=2026-12-31')).body.configured, true);
    assert.equal((await req('PATCH', '/settings', { caldav_url: 'ftp://nope' })).status, 400);
    await req('PATCH', '/settings', { caldav_url: null });
    assert.equal((await req('GET', '/calendar-events?from=2026-12-01&to=2026-12-31')).body.configured, false);

    const fromEnv = await setup(true);
    assert.equal((await fromEnv('GET', '/settings')).body.caldav_url, url);
    await fromEnv('PATCH', '/settings', { caldav_url: null });
    assert.equal((await fromEnv('GET', '/calendar-events?from=2026-12-01&to=2026-12-31')).body.configured, false);
  });

  test('create timed and all-day events, list them, and a repeated create is harmless', async () => {
    const req = await setup();
    const timed = await req('POST', '/calendar-events', { id: ID, title: 'Dentist, upstairs', all_day: false, start: '2026-12-24T17:00:00.000Z', end: '2026-12-24T18:00:00.000Z', notes: 'bring card\nfloor 2' });
    assert.equal(timed.status, 201);
    assert.equal(timed.body.title, 'Dentist, upstairs');
    assert.equal(timed.body.notes, 'bring card\nfloor 2');
    assert.ok(fake.items.get(`/cal/${ID}.ics`)!.body.includes('SUMMARY:Dentist\\, upstairs'));
    assert.equal((await req('POST', '/calendar-events', { id: ID, title: 'other', all_day: true, start: '2026-12-24', end: '2026-12-24' })).status, 200);

    await req('POST', '/calendar-events', { title: 'Trip', all_day: true, start: '2026-12-26', end: '2026-12-28' });
    assert.ok(/DTEND;VALUE=DATE:20261229/.test([...fake.items.values()][1].body));
    const list = (await req('GET', '/calendar-events?from=2026-12-01&to=2026-12-31')).body;
    assert.equal(list.configured, true);
    assert.deepEqual(list.events.map((e: any) => [e.title, e.all_day, e.start, e.end]), [
      ['Dentist, upstairs', false, '2026-12-24T17:00:00.000Z', '2026-12-24T18:00:00.000Z'],
      ['Trip', true, '2026-12-26', '2026-12-28'],
    ]);
    assert.equal((await req('GET', '/calendar-events?from=2027-01-01&to=2027-01-31')).body.events.length, 0);
    assert.equal((await req('POST', '/calendar-events', { title: 'bad', all_day: true, start: '2026-12-28', end: '2026-12-26' })).status, 400);
  });

  test('long event ids (base64 of long caldav paths) can be edited and deleted', async () => {
    const req = await setup();
    const href = `/cal/${'0d7a3f2c-9b41-4e8a-a6f1-3c2b9e7d5f10'.repeat(3)}.ics`;
    fake.items.set(href, {
      etag: '"l1"',
      body: [
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//elsewhere//EN', 'BEGIN:VEVENT', 'UID:long',
        'DTSTART:20261224T090000Z', 'DTEND:20261224T100000Z', 'SUMMARY:Long', 'END:VEVENT', 'END:VCALENDAR', '',
      ].join('\r\n'),
    });
    const [e] = (await req('GET', '/calendar-events?from=2026-12-24&to=2026-12-24')).body.events;
    assert.ok(e.id.length > 100);
    const edited = await req('PATCH', `/calendar-events/${e.id}`, { etag: e.etag, title: 'Longer' });
    assert.equal(edited.status, 200);
    assert.equal((await req('DELETE', `/calendar-events/${e.id}?etag=${encodeURIComponent(edited.body.etag)}`)).status, 204);
  });

  test('edits need the current etag and keep what they do not own', async () => {
    const req = await setup();
    fake.items.set('/cal/other.ics', {
      etag: '"x1"',
      body: [
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//elsewhere//EN', 'BEGIN:VEVENT', 'UID:other',
        'DTSTART;TZID=America/New_York:20261224T090000', 'DTEND;TZID=America/New_York:20261224T100000',
        'SUMMARY:Standup with a very long title that goes on and on so that the line gets fol', ' ded',
        'LOCATION:Room 4', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:ring', 'TRIGGER:-PT10M', 'END:VALARM',
        'END:VEVENT', 'END:VCALENDAR', '',
      ].join('\r\n'),
    });
    const [e] = (await req('GET', '/calendar-events?from=2026-12-24&to=2026-12-24')).body.events;
    assert.equal(e.start, '2026-12-24T14:00:00.000Z');
    assert.ok(e.title.endsWith('folded'));
    assert.equal((await req('PATCH', `/calendar-events/${e.id}`, { etag: '"stale"', title: 'x' })).status, 409);
    const edited = (await req('PATCH', `/calendar-events/${e.id}`, { etag: e.etag, title: 'Standup' })).body;
    assert.equal(edited.title, 'Standup');
    assert.equal(edited.start, e.start);
    const stored = fake.items.get('/cal/other.ics')!.body;
    assert.ok(stored.includes('LOCATION:Room 4'));
    assert.ok(stored.includes('DESCRIPTION:ring'));
    assert.ok(stored.includes('SEQUENCE:1'));
    assert.ok(stored.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75));
  });

  test('repeating events expand into read-only instances, minus exdates, with overrides', async () => {
    const req = await setup();
    fake.items.set('/cal/weekly.ics', {
      etag: '"w1"',
      body: [
        'BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:weekly',
        'DTSTART;TZID=America/Los_Angeles:20261201T090000', 'DTEND;TZID=America/Los_Angeles:20261201T093000',
        'RRULE:FREQ=WEEKLY;BYDAY=TU,TH;COUNT=6', 'EXDATE;TZID=America/Los_Angeles:20261203T090000', 'SUMMARY:Gym',
        'END:VEVENT', 'BEGIN:VEVENT', 'UID:weekly', 'RECURRENCE-ID;TZID=America/Los_Angeles:20261208T090000',
        'DTSTART;TZID=America/Los_Angeles:20261208T110000', 'DTEND;TZID=America/Los_Angeles:20261208T113000', 'SUMMARY:Gym (late)',
        'END:VEVENT', 'END:VCALENDAR', '',
      ].join('\r\n'),
    });
    const events = (await req('GET', '/calendar-events?from=2026-12-01&to=2026-12-31')).body.events;
    assert.deepEqual(events.map((e: any) => [e.title, e.start]), [
      ['Gym', '2026-12-01T17:00:00.000Z'],
      ['Gym (late)', '2026-12-08T19:00:00.000Z'],
      ['Gym', '2026-12-10T17:00:00.000Z'],
      ['Gym', '2026-12-15T17:00:00.000Z'],
      ['Gym', '2026-12-17T17:00:00.000Z'],
    ]);
    assert.ok(events.every((e: any) => e.recurring));
    assert.equal(new Set(events.map((e: any) => e.id)).size, events.length);
    assert.equal((await req('PATCH', `/calendar-events/${events[0].id}`, { etag: '"w1"', title: 'x' })).status, 400);
  });

  test('deletes need the current etag; a down server is a 502', async () => {
    const req = await setup();
    const e = (await req('POST', '/calendar-events', { title: 'Lunch', all_day: true, start: '2026-12-24', end: '2026-12-24' })).body;
    assert.equal((await req('DELETE', `/calendar-events/${e.id}?etag=${encodeURIComponent('"nope"')}`)).status, 409);
    assert.equal((await req('DELETE', `/calendar-events/${e.id}?etag=${encodeURIComponent(e.etag)}`)).status, 204);
    assert.equal(fake.items.size, 0);
    fake.setDown(true);
    try {
      const res = await req('GET', '/calendar-events?from=2026-12-01&to=2026-12-31');
      assert.equal(res.status, 502);
      assert.equal(res.body.error.code, 'bad_gateway');
    } finally {
      fake.setDown(false);
    }
  });
});
