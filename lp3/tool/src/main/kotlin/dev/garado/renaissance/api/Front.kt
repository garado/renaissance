package dev.garado.renaissance.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class Front(
    val id: String,
    val slug: String,
    val name: String,
    val position: Double,
    @SerialName("last_touched_at") val lastTouchedAt: String? = null,
    // campaigns with this as their primary front, by status
    @SerialName("campaign_counts") val campaignCounts: CampaignCounts = CampaignCounts(),
)

@Serializable
data class CampaignCounts(
    val active: Int = 0,
    val next: Int = 0,
    val someday: Int = 0,
    val done: Int = 0,
    val dropped: Int = 0,
)
