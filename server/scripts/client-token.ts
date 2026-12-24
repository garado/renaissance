// Usage: npm run client:token -- <name>
// Prints a new bearer token for an existing client. Its old token stops working.
import { rotateClientToken } from '../src/auth.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db.ts';

const name = process.argv[2];
if (!name) {
  console.error('Usage: npm run client:token -- <name>');
  process.exit(1);
}
const db = openDb(loadConfig().dbPath);
try {
  const token = rotateClientToken(db, name);
  console.log(`New token for "${name}" (shown only once; the old one no longer works):\n\n${token}\n`);
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  db.close();
}
