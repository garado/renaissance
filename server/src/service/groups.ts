import { transaction } from '../db.ts';
import { ApiError, badRequest, notFound } from '../errors.ts';
import { ulid } from '../ulid.ts';
import { type S, type Campaign, type CampaignGroup, type Query, type WriteCtx, type Created, type Row, type Changes, GROUP_FIELDS, diff, actionFor } from './shared.ts';
import { Fronts } from './fronts.ts';

export class Groups extends Fronts {
  listCampaignGroups(q: Query<'listCampaignGroups'> = {}): CampaignGroup[] {
    return (q.front_id
      ? this.all('SELECT * FROM campaign_groups WHERE deleted_at IS NULL AND front_id = ? ORDER BY position, created_at', q.front_id)
      : this.all(
        `SELECT g.* FROM campaign_groups g JOIN fronts f ON f.id = g.front_id
         WHERE g.deleted_at IS NULL ORDER BY f.position, g.position, g.created_at`,
      )) as CampaignGroup[];
  }

  getCampaignGroup(id: string): CampaignGroup {
    const row = this.row('campaign_groups', id);
    if (!row) throw notFound('Campaign group', id);
    return row as CampaignGroup;
  }

  createCampaignGroup(input: S['CampaignGroupCreate'], ctx: WriteCtx): Created<CampaignGroup> {
    return transaction(this.db, () => {
      if (input.id && this.row('campaign_groups', input.id)) {
        return { entity: this.getCampaignGroup(input.id), created: false };
      }
      this.assertExists('fronts', input.front_id, 'front_id');
      const name = input.name.trim();
      this.assertGroupNameFree(input.front_id, name, null);
      const id = input.id ?? ulid();
      const now = this.now();
      this.run(
        `INSERT INTO campaign_groups (id, front_id, name, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
        id, input.front_id, name,
        input.position ?? this.nextPosition('SELECT MAX(position) p FROM campaign_groups WHERE front_id = ?', input.front_id),
        now, now,
      );
      const entity = this.getCampaignGroup(id);
      this.appendEvent(ctx, 'campaign_group', id, 'created', input.front_id, null, entity);
      return { entity, created: true };
    });
  }

  updateCampaignGroup(id: string, patch: S['CampaignGroupPatch'], ctx: WriteCtx): CampaignGroup {
    return transaction(this.db, () => {
      const current = this.row('campaign_groups', id);
      if (!current) throw notFound('Campaign group', id);
      this.assertVersion(patch.version, current, () => this.getCampaignGroup(id));
      const name = patch.name?.trim();
      const changes = diff(current, { ...patch, name }, GROUP_FIELDS);
      const frontId = current.front_id as string;
      const del = this.deleteChange(current, patch.deleted, changes);
      if ('name' in changes && current.deleted_at === null) this.assertGroupNameFree(frontId, name!, id);
      if (del === 'restore') this.assertGroupNameFree(frontId, (name ?? current.name) as string, id);
      if (Object.keys(changes).length === 0) return this.getCampaignGroup(id);

      const batch = del ? { ...ctx, batchId: ctx.batchId ?? ulid() } : ctx;
      this.writeChanges('campaign_groups', id, patch.version, changes);
      this.appendEvent(batch, 'campaign_group', id, del === 'delete' ? 'deleted' : actionFor(changes, null), frontId, null, changes);
      if (del === 'delete') {
        for (const c of this.all('SELECT id, version FROM campaigns WHERE group_id = ?', id)) {
          this.setCampaignGroup(c, id, null, frontId, batch);
        }
      }
      if (del === 'restore') {
        const ungrouped = this.all(
          `SELECT id, version FROM campaigns WHERE group_id IS NULL AND front_id = ? AND id IN (
             SELECT entity_id FROM events WHERE batch_id = ? AND entity_type = 'campaign')`,
          frontId, this.deleteBatchOf(id) ?? '',
        );
        for (const c of ungrouped) this.setCampaignGroup(c, null, id, frontId, batch);
      }
      return this.getCampaignGroup(id);
    });
  }

  protected setCampaignGroup(c: Row, from: string | null, to: string | null, frontId: string, ctx: WriteCtx): void {
    const change: Changes = { group_id: [from, to] };
    this.writeChanges('campaigns', c.id as string, c.version as number, change);
    this.appendEvent(ctx, 'campaign', c.id as string, 'updated', frontId, c.id as string, change);
  }

  protected assertGroup(groupId: string, frontId: string): void {
    const g = this.row('campaign_groups', groupId);
    if (!g || g.deleted_at !== null) throw badRequest(`group_id:  does not exist`);
    if (g.front_id !== frontId) throw badRequest(`group_id:  belongs to another front`);
  }

  protected assertGroupNameFree(frontId: string, name: string, exceptId: string | null): void {
    if (this.get(
      'SELECT 1 FROM campaign_groups WHERE front_id = ? AND deleted_at IS NULL AND lower(name) = lower(?) AND id IS NOT ?',
      frontId, name, exceptId,
    )) throw new ApiError('conflict', `a group named "" already exists in this front`);
  }
}
