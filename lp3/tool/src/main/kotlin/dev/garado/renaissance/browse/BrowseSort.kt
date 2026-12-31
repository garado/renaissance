package dev.garado.renaissance.browse

import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.Front
import dev.garado.renaissance.api.Task
import dev.garado.renaissance.dates.sortKey

// the web's sorts (web/src/views/Campaigns.svelte, Fronts.svelte)

enum class CampaignSort(val label: String) {
    FRONT("Front"),
    DUE("Due"),
    PRIORITY("Priority"),
    NAME("Name"),
    UPDATED("Updated"),
}

enum class FrontSort(val label: String) {
    BOARD("Board"),
    NAME("Name"),
    TOUCHED("Touched"),
}

enum class DormantShown(val label: String) {
    SHOW("Show"),
    HIDE("Hide"),
}

private val PRIORITY_RANK = mapOf("high" to 0, "med" to 1, "low" to 3)

// campaigns come in front order then board position; that's FRONT, and ties keep it
fun sortCampaigns(campaigns: List<Campaign>, tasks: List<Task>, sort: CampaignSort, dormant: DormantShown): List<Campaign> {
    val shown = if (dormant == DormantShown.HIDE) campaigns.filter { !it.dormant } else campaigns
    return when (sort) {
        CampaignSort.FRONT -> shown
        CampaignSort.DUE -> shown.sortedWith(compareBy({ it.dueOn == null }, { it.dueOn?.let(::sortKey) }))
        CampaignSort.PRIORITY -> shown.sortedBy { PRIORITY_RANK[it.priority] ?: 2 }
        CampaignSort.NAME -> shown.sortedWith(compareBy(String.CASE_INSENSITIVE_ORDER) { it.name })
        CampaignSort.UPDATED -> {
            val latest = tasks.filter { it.campaignId != null }.groupBy { it.campaignId }
                .mapValues { (_, ts) -> ts.maxOf { it.updatedAt } }
            shown.sortedByDescending { maxOf(it.updatedAt, latest[it.id].orEmpty()) }
        }
    }
}

// "Social (3)": live campaigns
fun frontTitle(f: Front): String = with(f.campaignCounts) { "${f.name} (${active + next + someday})" }

// "3 active · 1 next · 2 done · 1 dormant", zeros left out
fun frontParts(f: Front, campaigns: List<Campaign>): List<String> {
    val c = f.campaignCounts
    val dormant = campaigns.count { it.frontId == f.id && it.dormant }
    return listOf(c.active to "active", c.next to "next", c.someday to "someday", c.done to "done", dormant to "dormant")
        .filter { it.first > 0 }
        .map { (n, label) -> "$n $label" }
}

// never touched first, then the longest untouched
fun sortFronts(fronts: List<Front>, sort: FrontSort): List<Front> = when (sort) {
    FrontSort.BOARD -> fronts
    FrontSort.NAME -> fronts.sortedWith(compareBy(String.CASE_INSENSITIVE_ORDER) { it.name })
    FrontSort.TOUCHED -> fronts.sortedBy { it.lastTouchedAt.orEmpty() }
}
