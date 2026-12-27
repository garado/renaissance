import { api, call, type CampaignGroup } from './api'
import { isConflict } from './session.svelte'
import { ulid } from './ulid'

class GroupsState {
  groups = $state<CampaignGroup[]>([])

  async load(): Promise<void> {
    this.groups = await call(api.GET('/campaign-groups'))
  }

  inFront(frontId: string): CampaignGroup[] {
    return this.groups.filter((g) => g.front_id === frontId)
  }

  find(id: string | null | undefined): CampaignGroup | undefined {
    return id ? this.groups.find((g) => g.id === id) : undefined
  }

  name(id: string | null | undefined): string {
    return this.find(id)?.name ?? ''
  }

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
      const latest = (err as { body?: { error?: { details?: { current?: CampaignGroup } } } }).body?.error?.details?.current
      if (!isConflict(err) || !latest) throw err
      updated = await send(latest.version)
    }
    this.#put(updated)
    return updated
  }

  async remove(group: CampaignGroup): Promise<CampaignGroup> {
    const gone = await call(api.PATCH('/campaign-groups/{id}', {
      params: { path: { id: group.id } }, body: { version: group.version, deleted: true },
    }))
    this.groups = this.groups.filter((g) => g.id !== group.id)
    return gone
  }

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
