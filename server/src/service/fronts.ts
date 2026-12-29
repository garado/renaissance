import { transaction } from '../db.ts';
import { ApiError, notFound } from '../errors.ts';
import { ulid } from '../ulid.ts';
import { type S, type Front, type Query, type WriteCtx, type Created, type Row, FRONT_FIELDS, FRONT_PALETTE, diff, actionFor } from './shared.ts';
import { Core } from './core.ts';

export class Fronts extends Core {
  listFronts(q: Query<'listFronts'> = {}): Front[] {
    const rows = q.status
      ? this.all('SELECT * FROM fronts WHERE status = ? ORDER BY position, created_at', q.status)
      : this.all('SELECT * FROM fronts ORDER BY position, created_at');
    return this.hydrateFronts(rows);
  }

  getFront(id: string): Front {
    const row = this.row('fronts', id);
    if (!row) throw notFound('Front', id);
    return this.hydrateFronts([row])[0];
  }

  createFront(input: S['FrontCreate'], ctx: WriteCtx): Created<Front> {
    return transaction(this.db, () => {
      if (input.id && this.row('fronts', input.id)) {
        return { entity: this.getFront(input.id), created: false };
      }
      this.assertSlugFree(input.slug);
      const id = input.id ?? ulid();
      const now = this.now();
      this.run(
        `INSERT INTO fronts (id, slug, name, description, status, color, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, input.slug, input.name, input.description ?? null, input.status ?? 'active',
        input.color ?? this.nextColor(),
        input.position ?? this.nextPosition('SELECT MAX(position) p FROM fronts'), now, now,
      );
      const entity = this.getFront(id);
      this.appendEvent(ctx, 'front', id, 'created', id, null, entity);
      return { entity, created: true };
    });
  }

  updateFront(id: string, patch: S['FrontPatch'], ctx: WriteCtx): Front {
    return transaction(this.db, () => {
      const current = this.row('fronts', id);
      if (!current) throw notFound('Front', id);
      this.assertVersion(patch.version, current, () => this.getFront(id));
      const changes = diff(current, patch, FRONT_FIELDS);
      if (Object.keys(changes).length === 0) return this.getFront(id);
      if ('slug' in changes) this.assertSlugFree(patch.slug!);
      this.writeChanges('fronts', id, patch.version, changes);
      this.appendEvent(ctx, 'front', id, actionFor(changes, null), id, null, changes);
      return this.getFront(id);
    });
  }

  protected assertSlugFree(slug: string): void {
    if (this.get('SELECT 1 FROM fronts WHERE slug = ?', slug)) {
      throw new ApiError('conflict', `slug "${slug}" is already taken`);
    }
  }

  protected nextColor(): string {
    const n = this.get('SELECT COUNT(*) n FROM fronts')!.n as number;
    return FRONT_PALETTE[n % FRONT_PALETTE.length];
  }

  protected hydrateFronts(rows: Row[]): Front[] {
    const counts = new Map<string, Front['campaign_counts']>();
    for (const r of this.all('SELECT front_id, status, COUNT(*) n FROM campaigns WHERE deleted_at IS NULL GROUP BY front_id, status')) {
      const id = r.front_id as string;
      if (!counts.has(id)) counts.set(id, { active: 0, next: 0, someday: 0, done: 0, dropped: 0 });
      counts.get(id)![r.status as keyof Front['campaign_counts']] = r.n as number;
    }
    return rows.map((r) => ({
      ...(r as Omit<Front, 'campaign_counts'>),
      campaign_counts: counts.get(r.id as string) ?? { active: 0, next: 0, someday: 0, done: 0, dropped: 0 },
    }));
  }
}
