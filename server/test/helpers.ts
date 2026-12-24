import { buildApp } from '../src/app.ts';
import { createClient } from '../src/auth.ts';
import { openDb } from '../src/db.ts';

export const TZ = 'America/Los_Angeles';

/** A clock the test can move. Starts at 2026-12-23 10:00 Pacific. */
export function testClock(start = '2026-12-23T18:00:00.000Z') {
  let ms = Date.parse(start);
  return {
    now: () => new Date(ms),
    advance: (minutes: number) => { ms += minutes * 60_000; },
    set: (isoString: string) => { ms = Date.parse(isoString); },
  };
}

export async function setup() {
  const db = openDb(':memory:');
  const clock = testClock();
  const { token } = createClient(db, 'test');
  const { token: phoneToken } = createClient(db, 'phone');
  const app = await buildApp({ db, timezone: TZ, clock });

  async function req(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await app.inject({
      method: method as 'GET', url, payload: body as object,
      headers: { authorization: `Bearer ${token}`, ...headers },
    });
    return { status: res.statusCode, body: res.body ? res.json() : undefined };
  }

  const eventCount = () => (db.prepare('SELECT COUNT(*) n FROM events').get()!.n as number);
  const lastEvent = async () => (await req('GET', '/events?limit=1000')).body.at(-1);

  async function front(slug = 'intellectual', extra: object = {}) {
    return (await req('POST', '/fronts', { slug, name: `The ${slug} front`, ...extra })).body;
  }
  async function campaign(front_id: string, extra: object = {}) {
    return (await req('POST', '/campaigns', { front_id, name: 'World War I', status: 'active', ...extra })).body;
  }
  async function task(extra: object = {}) {
    return (await req('POST', '/tasks', { title: 'Read The Guns of August', ...extra })).body;
  }

  return { app, db, clock, token, phoneToken, req, eventCount, lastEvent, front, campaign, task };
}
