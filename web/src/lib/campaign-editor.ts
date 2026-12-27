import type { components } from './api-types'
import type { Campaign, Front } from './api'

export interface CampaignEditor {
  fronts: Front[]
  error: string | null
  findCampaign(id: string): Campaign | undefined
  updateCampaign(
    campaign: Campaign,
    changes: Omit<components['schemas']['CampaignPatch'], 'version'>,
  ): Promise<Campaign | undefined>
}
