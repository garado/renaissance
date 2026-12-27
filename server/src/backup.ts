import { accessSync, constants, readdirSync, statSync, unlinkSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import type { Db } from './db.ts';

const FILE_RE = /^renaissance-\d{4}-\d{2}-\d{2}-\d{6}\.db$/;

/** why the folder can't take backups, or null if it can */
export function backupDirProblem(dir: string): string | null {
  if (!isAbsolute(dir)) return 'must be an absolute path';
  try {
    if (!statSync(dir).isDirectory()) return 'is not a folder';
  } catch {
    return 'does not exist';
  }
  try {
    accessSync(dir, constants.W_OK);
  } catch {
    return 'is not writable';
  }
  return null;
}

/** copies the database into dir as renaissance-<stamp>.db and keeps the newest `keep` copies */
export function backupTo(db: Db, dir: string, keep: number, stamp: string): string {
  const problem = backupDirProblem(dir);
  if (problem) throw new Error(`${dir} ${problem}`);
  const file = join(dir, `renaissance-${stamp}.db`);
  // VACUUM INTO makes a consistent copy while the server runs
  db.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`);
  const old = readdirSync(dir).filter((f) => FILE_RE.test(f)).sort().reverse().slice(keep);
  for (const f of old) unlinkSync(join(dir, f));
  return file;
}
