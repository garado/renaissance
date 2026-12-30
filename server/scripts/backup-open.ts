import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Decrypter } from 'age-encryption';
import { checkIntegrity } from '../src/backup.ts';

const [backup, keyFile, out] = process.argv.slice(2).map((p) => resolve(process.env.INIT_CWD ?? process.cwd(), p));
if (!backup || !keyFile || !out) {
  console.error('usage: npm run backup:open -- <backup.db.age> <file with AGE-SECRET-KEY-1…> <out.db>');
  process.exit(1);
}
const identity = readFileSync(keyFile, 'utf8').split('\n').map((l) => l.trim()).find((l) => l.startsWith('AGE-SECRET-KEY-1'));
if (!identity) {
  console.error(`${keyFile} has no AGE-SECRET-KEY-1… line`);
  process.exit(1);
}
const d = new Decrypter();
d.addIdentity(identity);
writeFileSync(out, await d.decrypt(readFileSync(backup)), { mode: 0o600, flag: 'wx' });
checkIntegrity(out);
console.log(`opened ${backup} into ${out}; it passes the integrity check`);
