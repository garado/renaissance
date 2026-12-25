import type { components } from './api-types'
import { api, call, type Campaign, type Front } from './api'
import { Live } from './live'
import { groupsState } from './groups.svelte'
import { positionAt } from './positions'
import { errorMessage, isConflict } from './session.svelte'
import { ulid } from './ulid'

type S = components['schemas']
export type CampaignStatus = S['CampaignStatus']
type CampaignChanges = Omit<S['CampaignPatch'], 'version'>
type FrontChanges = Omit<S['FrontPatch'], 'version'>

/** The lanes of a front's board, in order. Dropped campaigns aren't shown. */
export const LANES = ['active', 'next', 'someday', 'done'] as const satisfies readonly CampaignStatus[]
export type Lane = (typeof LANES)[number]

export const laneKey = (frontId: string, status: Lane) => `${frontId}:${status}`

class FrontsState {
  fronts = $state<Front[]>([])
  campaigns = $state<Campaign[]>([])
  loaded = $state(false)
  error = $state<string | null>(null)

  /** Drag-and-drop state, shared by all lanes of all fronts. */
  dragging = $state<Campaign | null>(null)
  dropLane = $state<string | undefined>(undefined)
  dropIndex = $state(0)

  #loading = false
  #reloadQueued = false
  readonly live = new Live(() => this.load(), () => this.dragging !== null || this.#loading)

  front(id: string | null | undefined): Front | undefined {
    return this.fronts.find((f) => f.id === id)
  }

  findCampaign(id: string): Campaign | undefined {
    return this.campaigns.find((c) => c.id === id)
  }

  /** A lane's campaigns: by position, except done, which shows the latest finished first. */
  lane(frontId: string, status: Lane): Campaign[] {
    const list = this.campaigns.filter((c) => c.front_id === frontId && c.status === status && c.deleted_at === null)
    return status === 'done'
      ? list.sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
      : list.sort((a, b) => a.position - b.position)
  }

  async load(): Promise<void> {
    if (this.#loading) {
      this.#reloadQueued = true
      return
    }
    this.#loading = true
    try {
      await this.live.sync() // before the data, so no change in between is missed
      const [fronts, campaigns] = await Promise.all([
        call(api.GET('/fronts')),
        call(api.GET('/campaigns')),
        groupsState.load(),
      ])
      this.fronts = fronts
      this.campaigns = campaigns
      this.loaded = true
    } catch (err) {
      this.#fail(err)
    } finally {
      this.#loading = false
    }
    if (this.#reloadQueued) {
      this.#reloadQueued = false
      await this.load()
    }
  }

  async createCampaign(frontId: string, status: Lane, name: string): Promise<boolean> {
    try {
      const campaign = await call(api.POST('/campaigns', { body: { id: ulid(), front_id: frontId, status, name } }))
      this.campaigns.push(campaign)
      this.error = null
      void this.#refreshFronts()
      return true
    } catch (err) {
      this.#fail(err)
      return false
    }
  }

  /** Sends only the given changes, with the version we last saw. Returns undefined on failure. */
  async updateCampaign(campaign: Campaign, changes: CampaignChanges): Promise<Campaign | undefined> {
    try {
      const updated = await call(api.PATCH('/campaigns/{id}', {
        params: { path: { id: campaign.id } },
        body: { version: campaign.version, ...changes },
      }))
      this.#putCampaign(updated)
      this.error = null
      void this.#refreshFronts() // counts and last-touched may have changed
      return updated
    } catch (err) {
      if (isConflict(err)) this.error = 'That campaign changed somewhere else. Showing the latest version.'
      else this.#fail(err)
      await this.load()
    }
  }

  /** Moves a campaign to `index` in a lane, possibly of another front. */
  async moveCampaign(campaign: Campaign, frontId: string, status: Lane, index: number): Promise<void> {
    const others = this.lane(frontId, status).filter((c) => c.id !== campaign.id)
    const changes: CampaignChanges = {}
    if (status !== 'done') {
      const position = positionAt(others.map((c) => c.position), index)
      if (position !== campaign.position) changes.position = position
    }
    if (status !== campaign.status) changes.status = status
    if (frontId !== campaign.front_id) changes.front_id = frontId
    if (Object.keys(changes).length === 0) return
    // Show the move at once; the server's answer replaces it.
    this.#putCampaign({ ...campaign, ...changes } as Campaign)
    await this.updateCampaign(campaign, changes)
  }

  async updateFront(front: Front, changes: FrontChanges): Promise<Front | undefined> {
    try {
      const updated = await call(api.PATCH('/fronts/{id}', {
        params: { path: { id: front.id } },
        body: { version: front.version, ...changes },
      }))
      const i = this.fronts.findIndex((f) => f.id === updated.id)
      if (i !== -1) this.fronts[i] = updated
      this.error = null
      return updated
    } catch (err) {
      if (isConflict(err)) this.error = 'That front changed somewhere else. Showing the latest version.'
      else this.#fail(err)
      await this.load()
    }
  }

  #putCampaign(campaign: Campaign): void {
    const i = this.campaigns.findIndex((c) => c.id === campaign.id)
    if (i === -1) this.campaigns.push(campaign)
    else this.campaigns[i] = campaign
  }

  async #refreshFronts(): Promise<void> {
    try {
      this.fronts = await call(api.GET('/fronts'))
    } catch {
      /* the next poll catches up */
    }
  }

  #fail(err: unknown): void {
    const message = errorMessage(err)
    if (message === null) this.live.stop()
    else this.error = message
  }
}

export const frontsState = new FrontsState()
