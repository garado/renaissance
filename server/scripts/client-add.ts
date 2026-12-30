import { createClient, type Scope } from '../src/auth.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db.ts';

const [name, scopeArg = 'full'] = process.argv.slice(2);
if (!name || (scopeArg !== 'full' && scopeArg !== 'data')) {
  console.error('Usage: npm run client:add -- <name> [full|data]   (e.g. web full, phone data; default full)');
  process.exit(1);
}
const db = openDb(loadConfig().dbPath);
try {
  const { token } = createClient(db, name, scopeArg as Scope);
  console.log(`Client "${name}" (${scopeArg} access) created. Its token (shown only once):\n\n${token}\n`);
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  db.close();
}
