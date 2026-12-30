import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildApp } from '../src/app.ts';
import { createClient } from '../src/auth.ts';
import { openDb } from '../src/db.ts';
import { TZ } from './helpers.ts';

async function setupWeb() {
  const dir = mkdtempSync(join(tmpdir(), 'renaissance-web-'));
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>r</title>');
  writeFileSync(join(dir, 'assets', 'index-abc.js'), 'console.log(1)');
  writeFileSync(join(dir, 'secret.db'), 'nope');
  writeFileSync(join(tmpdir(), 'renaissance-outside.html'), 'outside');
  const db = openDb(':memory:');
  const { token } = createClient(db, 'web');
  const app = await buildApp({ db, timezone: TZ, webDir: dir });
  return { app, token };
}

test('web: serves index and assets', async () => {
  const { app } = await setupWeb();
  const index = await app.inject({ method: 'GET', url: '/' });
  assert.equal(index.statusCode, 200);
  assert.match(index.headers['content-type'] as string, /text\/html/);
  assert.equal(index.headers['cache-control'], 'no-cache');
  assert.equal(index.headers['x-content-type-options'], 'nosniff');

  const js = await app.inject({ method: 'GET', url: '/assets/index-abc.js' });
  assert.equal(js.statusCode, 200);
  assert.match(js.headers['content-type'] as string, /javascript/);
  assert.match(js.headers['cache-control'] as string, /immutable/);
});

test('web: api is reachable under /api and at the root', async () => {
  const { app, token } = await setupWeb();
  const headers = { authorization: `Bearer ${token}` };
  assert.equal((await app.inject({ method: 'GET', url: '/api/fronts', headers })).statusCode, 200);
  assert.equal((await app.inject({ method: 'GET', url: '/fronts', headers })).statusCode, 200);
  assert.equal((await app.inject({ method: 'GET', url: '/api/fronts' })).statusCode, 401);
  assert.equal((await app.inject({ method: 'GET', url: '/api/health' })).statusCode, 200);
});

test('web: unknown, odd and escaping paths are 404', async () => {
  const { app } = await setupWeb();
  for (const url of ['/nope.js', '/secret.db', '/assets', '/../renaissance-outside.html', '/%2e%2e/renaissance-outside.html']) {
    const res = await app.inject({ method: 'GET', url });
    assert.equal(res.statusCode, 404, url);
    assert.equal(res.json().error.code, 'not_found', url);
  }
  // fastify rejects bad encoding before the route
  assert.equal((await app.inject({ method: 'GET', url: '/%E0%A4%A' })).statusCode, 400);
});

test('web: off by default', async () => {
  const db = openDb(':memory:');
  const app = await buildApp({ db, timezone: TZ });
  assert.equal((await app.inject({ method: 'GET', url: '/' })).statusCode, 404);
});
