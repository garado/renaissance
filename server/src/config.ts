import { join } from 'node:path';
import { isValidTimeZone } from './time.ts';

export interface Config {
  host: string;
  port: number;
  dbPath: string;
  timezone: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const timezone = env.RENAISSANCE_TZ || Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!isValidTimeZone(timezone)) throw new Error(`Invalid RENAISSANCE_TZ: ${timezone}`);
  return {
    host: env.HOST || '127.0.0.1',
    port: Number(env.PORT || 4000),
    dbPath: env.RENAISSANCE_DB || join(import.meta.dirname, '..', 'data', 'renaissance.db'),
    timezone,
  };
}
