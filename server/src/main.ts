import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { openDb } from './db.ts';

process.umask(0o077);
const config = loadConfig();
const db = openDb(config.dbPath);
const app = await buildApp({ db, timezone: config.timezone, caldav: config.caldav, webDir: config.webDir, logger: { level: 'info' }, backups: true });

if (!db.prepare('SELECT 1 FROM clients WHERE revoked_at IS NULL').get()) {
  app.log.warn('No clients yet. Create one with: npm run client:add -- web');
}

await app.listen({ host: config.host, port: config.port });
app.log.info(`db=${config.dbPath} timezone=${config.timezone}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await app.close();
    db.close();
    process.exit(0);
  });
}
