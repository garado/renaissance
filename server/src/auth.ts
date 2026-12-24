import { createHash, randomBytes } from 'node:crypto';
import type { Db } from './db.ts';
import { ulid } from './ulid.ts';

export interface Client {
  id: string;
  name: string;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Creates a client and returns its token. Only the hash is stored. */
export function createClient(db: Db, name: string): { client: Client; token: string } {
  if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(name)) {
    throw new Error('Client name must be 1-32 chars of a-z, 0-9, _ or - (it becomes the event source)');
  }
  if (db.prepare('SELECT 1 FROM clients WHERE name = ?').get(name)) {
    throw new Error(`A client named "${name}" already exists`);
  }
  const token = randomBytes(32).toString('base64url');
  const client = { id: ulid(), name };
  db.prepare('INSERT INTO clients (id, name, token_hash, created_at) VALUES (?, ?, ?, ?)')
    .run(client.id, name, hashToken(token), new Date().toISOString());
  return { client, token };
}

export function clientForToken(db: Db, token: string): Client | null {
  const row = db.prepare('SELECT id, name FROM clients WHERE token_hash = ? AND revoked_at IS NULL')
    .get(hashToken(token));
  return row ? { id: row.id as string, name: row.name as string } : null;
}
