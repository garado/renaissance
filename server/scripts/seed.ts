// Usage: npm run seed [-- path/to/fronts.json]   (default: seed/fronts.local.json)
// Loads fronts and campaigns. Safe to re-run: existing fronts (by slug) and
// campaigns (by name within a front) are skipped. Events get source "seed".
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from '../src/config.ts';
import { openDb, transaction } from '../src/db.ts';
import { Service } from '../src/service.ts';
import { ulid } from '../src/ulid.ts';

interface SeedFile {
  fronts: {
    slug: string;
    name: string;
    description?: string;
    status?: 'active' | 'paused';
    campaigns?: {
      name: string;
      description?: string;
      status?: 'active' | 'next' | 'someday' | 'done' | 'dropped';
      due_on?: string;
    }[];
  }[];
}

const path = process.argv[2] ?? join(import.meta.dirname, '..', 'seed', 'fronts.local.json');
const seed = JSON.parse(readFileSync(path, 'utf8')) as SeedFile;
const config = loadConfig();
const db = openDb(config.dbPath);
const service = new Service(db, { timezone: config.timezone });
const ctx = { source: 'seed', batchId: ulid() };

let fronts = 0;
let campaigns = 0;
transaction(db, () => {
  const existing = new Map(service.listFronts().map((f) => [f.slug, f]));
  for (const f of seed.fronts) {
    let front = existing.get(f.slug);
    if (!front) {
      const { campaigns: _, ...input } = f;
      front = service.createFront(input, ctx).entity;
      fronts++;
    }
    const names = new Set(service.listCampaigns({ front_id: front.id }).map((c) => c.name));
    for (const c of f.campaigns ?? []) {
      if (names.has(c.name)) continue;
      service.createCampaign({ ...c, front_id: front.id }, ctx);
      campaigns++;
    }
  }
});
db.close();
console.log(`Seeded ${fronts} fronts and ${campaigns} campaigns from ${path}`);
