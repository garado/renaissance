import { constants, createReadStream } from 'node:fs';
import { access, chmod, copyFile, mkdtemp, readdir, rename, rm, stat, unlink } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import type { Db } from './db.ts';

const FILE_RE = /^renaissance-\d{4}-\d{2}-\d{2}-\d{6}\.db$/;

/** why the folder can't take backups, or null if it can */
export async function backupDirProblem(dir: string): Promise<string | null> {
  if (!isAbsolute(dir)) return 'must be an absolute path';
  try {
    if (!(await stat(dir)).isDirectory()) return 'is not a folder';
  } catch {
    return 'does not exist';
  }
  try {
    await access(dir, constants.W_OK);
  } catch {
    return 'is not writable';
  }
  return null;
}

/**
 * Snapshots the database to a local temp file (fast, blocks briefly), then copies it
 * into dir off the main thread, so a slow network share doesn't stall requests.
 * Keeps the newest `keep` copies.
 */
export async function backupTo(db: Db, dir: string, keep: number, stamp: string): Promise<string> {
  const problem = await backupDirProblem(dir);
  if (problem) throw new Error(`${dir} ${problem}`);
  const name = `renaissance-${stamp}.db`;
  const tmp = await mkdtemp(join(tmpdir(), 'renaissance-backup-'));
  try {
    const snapshot = join(tmp, name);
    // VACUUM INTO makes a consistent copy while the server runs
    db.exec(`VACUUM INTO '${snapshot.replaceAll("'", "''")}'`);
    checkIntegrity(snapshot);
    const file = join(dir, name);
    // copy under a temp name so a half-written file never counts as a backup
    try {
      await copyFile(snapshot, `${file}.partial`);
      await chmod(`${file}.partial`, 0o600).catch(() => {});
      if ((await sha256(`${file}.partial`)) !== (await sha256(snapshot))) throw new Error('the copy does not match the snapshot');
      await rename(`${file}.partial`, file);
    } catch (err) {
      await rm(`${file}.partial`, { force: true }).catch(() => {});
      throw err;
    }
    const old = (await readdir(dir)).filter((f) => FILE_RE.test(f)).sort().reverse().slice(keep);
    for (const f of old) await unlink(join(dir, f));
    return file;
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

export function checkIntegrity(path: string): void {
  const copy = new DatabaseSync(path, { readOnly: true });
  try {
    const rows = copy.prepare('PRAGMA integrity_check').all().map((r) => Object.values(r)[0]);
    if (rows.length !== 1 || rows[0] !== 'ok') throw new Error(`the snapshot failed its integrity check: ${rows.slice(0, 3).join('; ')}`);
  } finally {
    copy.close();
  }
}

function sha256(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(path).on('data', (d) => hash.update(d)).on('end', () => resolve(hash.digest('hex'))).on('error', reject);
  });
}
