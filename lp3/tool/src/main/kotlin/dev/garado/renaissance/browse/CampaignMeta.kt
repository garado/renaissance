package dev.garado.renaissance.browse

import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.Task
import dev.garado.renaissance.dates.dueText
import dev.garado.renaissance.dates.shortDate
import dev.garado.renaissance.dates.sortKey
import java.time.LocalDate

// the line under a campaign's name, as on the web board (CampaignLane.svelte):
// done/all tasks (dropped ones left out) · scheduled · next task due (if before the campaign's own) · due
data class CampaignMeta(val progress: String?, val parts: List<String>) {
    val isEmpty: Boolean get() = progress == null && parts.isEmpty()
}

fun campaignMeta(campaign: Campaign, tasks: List<Task>, today: LocalDate): CampaignMeta {
    val mine = tasks.filter { it.campaignId == campaign.id && it.status != "dropped" }
    val progress = if (mine.isEmpty()) null else "${mine.count { it.status == "done" }}/${mine.size}"

    val nextDue = mine.filter { it.open && it.dueOn != null }.minByOrNull { sortKey(it.dueOn!!) }?.dueOn
        ?.takeIf { campaign.dueOn == null || sortKey(it) < sortKey(campaign.dueOn) }

    val parts = listOfNotNull(
        campaign.scheduledOn?.let { shortDate(it, today) },
        nextDue?.let { "next ${dueText(it, today)}" },
        campaign.dueOn?.let { dueText(it, today) },
    )
    return CampaignMeta(progress, parts)
}
