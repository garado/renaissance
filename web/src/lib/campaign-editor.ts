import type { components } from './api-types'
import type { Campaign, Front } from './api'

/** What the campaign edit window needs from the page that opens it (fronts or campaigns). */
export interface CampaignEditor {
  fronts: Front[]
  error: string | null
  findCampaign(id: string): Campaign | undefined
  /** Sends only the given changes. Returns undefined on failure (message in `error`). */
  updateCampaign(
    campaign: Campaign,
    changes: Omit<components['schemas']['CampaignPatch'], 'version'>,
  ): Promise<Campaign | undefined>
}
