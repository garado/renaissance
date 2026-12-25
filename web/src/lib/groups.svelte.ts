import { api, call, type CampaignGroup } from './api'
import { isConflict } from './session.svelte'
import { ulid } from './ulid'

/**
 * Campaign groups (e.g. "Light Phone" inside Technical), shared by every page.
 * The board and fronts stores load them with their own data, so live updates
 * cover them too. Writes throw ApiFailure; callers show errorMessage().
 */
class GroupsState {
  groups = $state<CampaignGroup[]>([])

  async load(): Promise<void> {
    this.groups = await call(api.GET('/campaign-groups'))
  }

  /** A front's groups, in their order. */
  inFront(frontId: string): CampaignGroup[] {
    return this.groups.filter((g) => g.front_id === frontId)
  }

  find(id: string | null | undefined): CampaignGroup | undefined {
    return id ? this.groups.find((g) => g.id === id) : undefined
  }

  name(id: string | null | undefined): string {
    return this.find(id)?.name ?? ''
  }

  /** Creates a group, or returns the front's existing one with that name (ignoring case). */
  async create(frontId: string, name: string): Promise<CampaignGroup> {
    const existing = this.inFront(frontId).find((g) => g.name.toLowerCase() === name.trim().toLowerCase())
    if (existing) return existing
    const group = await call(api.POST('/campaign-groups', { body: { id: ulid(), front_id: frontId, name } }))
    this.groups = [...this.groups, group]
    return group
  }

  async rename(group: CampaignGroup, name: string): Promise<CampaignGroup> {
    const send = (version: number) =>
      call(api.PATCH('/campaign-groups/{id}', { params: { path: { id: group.id } }, body: { version, name } }))
    let updated: CampaignGroup
    try {
      updated = await send(group.version)
    } catch (err) {
      // Changed elsewhere meanwhile: retry on the newest version.
      const latest = (err as { body?: { error?: { details?: { current?: CampaignGroup } } } }).body?.error?.details?.current
      if (!isConflict(err) || !latest) throw err
      updated = await send(latest.version)
    }
    this.#put(updated)
    return updated
  }

  /** Deletes the group (its campaigns stay, ungrouped). Returns it, for undo. */
  async remove(group: CampaignGroup): Promise<CampaignGroup> {
    const gone = await call(api.PATCH('/campaign-groups/{id}', {
      params: { path: { id: group.id } }, body: { version: group.version, deleted: true },
    }))
    this.groups = this.groups.filter((g) => g.id !== group.id)
    return gone
  }

  /** Undoes remove(): the group comes back with the campaigns its delete ungrouped. */
  async restore(gone: CampaignGroup): Promise<void> {
    const back = await call(api.PATCH('/campaign-groups/{id}', {
      params: { path: { id: gone.id } }, body: { version: gone.version, deleted: false },
    }))
    this.#put(back)
  }

  #put(group: CampaignGroup): void {
    const i = this.groups.findIndex((g) => g.id === group.id)
    if (i === -1) this.groups = [...this.groups, group]
    else this.groups[i] = group
  }
}

export const groupsState = new GroupsState()
