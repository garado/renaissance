package dev.garado.renaissance

import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.CampaignCounts
import dev.garado.renaissance.browse.frontParts
import dev.garado.renaissance.browse.frontTitle
import dev.garado.renaissance.api.Front
import dev.garado.renaissance.api.Task
import dev.garado.renaissance.browse.CampaignSort
import dev.garado.renaissance.browse.DormantShown
import dev.garado.renaissance.browse.FrontSort
import dev.garado.renaissance.browse.sortCampaigns
import dev.garado.renaissance.browse.sortFronts
import kotlin.test.Test
import kotlin.test.assertEquals

class BrowseSortTest {
    private val campaigns = listOf(
        Campaign("a", "f", "beta", "active", 1.0, dueOn = "2027-03", priority = "low", updatedAt = "2026-12-01T00:00:00Z"),
        Campaign("b", "f", "Alpha", "active", 2.0, priority = "high", updatedAt = "2026-12-20T00:00:00Z", dormant = true),
        Campaign("c", "f", "gamma", "active", 3.0, dueOn = "2027-01-15", updatedAt = "2026-11-01T00:00:00Z"),
    )
    private val tasks = listOf(Task("t", "c", "x", "todo", updatedAt = "2026-12-29T00:00:00Z"))

    private fun ids(sort: CampaignSort, dormant: DormantShown = DormantShown.SHOW) =
        sortCampaigns(campaigns, tasks, sort, dormant).map { it.id }

    @Test
    fun `campaign sorts`() {
        assertEquals(listOf("a", "b", "c"), ids(CampaignSort.FRONT))
        assertEquals(listOf("c", "a", "b"), ids(CampaignSort.DUE)) // undated last
        assertEquals(listOf("b", "c", "a"), ids(CampaignSort.PRIORITY)) // high, none, low
        assertEquals(listOf("b", "a", "c"), ids(CampaignSort.NAME))
        assertEquals(listOf("c", "b", "a"), ids(CampaignSort.UPDATED)) // c's task changed last
        assertEquals(listOf("a", "c"), ids(CampaignSort.FRONT, DormantShown.HIDE))
    }

    @Test
    fun `front counts`() {
        val f = Front("f", "s", "Social", 1.0, campaignCounts = CampaignCounts(active = 3, next = 1, done = 2, dropped = 4))
        assertEquals("Social (4)", frontTitle(f))
        assertEquals(listOf("3 active", "1 next", "2 done", "1 dormant"), frontParts(f, campaigns))
        assertEquals("Empty (0)", frontTitle(Front("e", "e", "Empty", 2.0)))
        assertEquals(emptyList(), frontParts(Front("e", "e", "Empty", 2.0), campaigns))
    }

    @Test
    fun `front sorts`() {
        val fronts = listOf(
            Front("1", "w", "Work", 1.0, "2026-12-20T00:00:00Z"),
            Front("2", "a", "admin", 2.0, null),
            Front("3", "s", "Social", 3.0, "2026-10-01T00:00:00Z"),
        )
        assertEquals(listOf("1", "2", "3"), sortFronts(fronts, FrontSort.BOARD).map { it.id })
        assertEquals(listOf("2", "3", "1"), sortFronts(fronts, FrontSort.NAME).map { it.id })
        assertEquals(listOf("2", "3", "1"), sortFronts(fronts, FrontSort.TOUCHED).map { it.id }) // never touched first
    }
}
