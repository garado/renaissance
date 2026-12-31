package dev.garado.renaissance

import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.Front
import dev.garado.renaissance.api.Task
import dev.garado.renaissance.browse.CampaignMeta
import dev.garado.renaissance.browse.campaignMeta
import dev.garado.renaissance.data.appLists
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals

class CampaignMetaTest {
    private val today = LocalDate.of(2026, 12, 30)
    private fun campaign(id: String = "c", front: String = "f", status: String = "active", position: Double = 1.0, due: String? = null, scheduled: String? = null) =
        Campaign(id, front, "Continue career progression", status, position, due, scheduled)
    private fun task(status: String, due: String? = null, campaign: String? = "c") = Task("t$status$due", campaign, "x", status, due)

    @Test
    fun `progress and next due, like the screenshot`() {
        val meta = campaignMeta(campaign(), listOf(task("todo", "2027-12")), today)
        assertEquals(CampaignMeta("0/1", listOf("next due dec 2027")), meta)
    }

    @Test
    fun `dropped tasks don't count, other campaigns' tasks are ignored`() {
        val tasks = listOf(task("done"), task("todo"), task("dropped"), task("done", campaign = "other"))
        assertEquals("1/2", campaignMeta(campaign(), tasks, today).progress)
    }

    @Test
    fun `next due only when before the campaign's own due date`() {
        val tasks = listOf(task("todo", "2027-03"), task("started", "2027-02-01"), task("done", "2027-01-01"))
        assertEquals(listOf("next due in 33 days", "due Q2 2027"), campaignMeta(campaign(due = "2027-Q2"), tasks, today).parts)
        assertEquals(listOf("due jan 2027"), campaignMeta(campaign(due = "2027-01"), tasks, today).parts)
    }

    @Test
    fun `scheduled comes first, nothing when there's nothing`() {
        assertEquals(listOf("in 3d"), campaignMeta(campaign(scheduled = "2027-01-02"), emptyList(), today).parts)
        assertEquals(true, campaignMeta(campaign(), emptyList(), today).isEmpty)
    }

    @Test
    fun `lists keep live campaigns, in front order then position`() {
        val fronts = listOf(Front("f2", "b", "B", 1.0), Front("f1", "a", "A", 2.0))
        val campaigns = listOf(
            campaign("x", "f1", position = 1.0),
            campaign("y", "f2", position = 2.0),
            campaign("z", "f2", position = 1.0),
            campaign("done", "f2", status = "done"),
            campaign("dropped", "f1", status = "dropped"),
        )
        assertEquals(listOf("z", "y", "x"), appLists(fronts, campaigns, emptyList()).campaigns.map { it.id })
    }
}
