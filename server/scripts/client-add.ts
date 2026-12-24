// Usage: npm run client:add -- <name>
// Creates a client and prints its bearer token once. The name becomes the event source.
import { createClient } from '../src/auth.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db.ts';

const name = process.argv[2];
if (!name) {
  console.error('Usage: npm run client:add -- <name>   (e.g. web, phone, cli)');
  process.exit(1);
}
const db = openDb(loadConfig().dbPath);
try {
  const { token } = createClient(db, name);
  console.log(`Client "${name}" created. Its token (shown only once):\n\n${token}\n`);
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  db.close();
}
