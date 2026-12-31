package dev.garado.renaissance

import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.Front
import dev.garado.renaissance.api.Task
import dev.garado.renaissance.data.appLists
import dev.garado.renaissance.search.ResultKind
import dev.garado.renaissance.search.groupResults
import dev.garado.renaissance.search.searchAll
import dev.garado.renaissance.search.searchTargets
import kotlin.test.Test
import kotlin.test.assertEquals

class SearchTest {
    private val lists = appLists(
        listOf(Front("f", "w", "Work", 1.0)),
        listOf(Campaign("c", "f", "Develop app", "active", 1.0)),
        listOf(
            Task("t1", "c", "Write app tests", "todo"),
            Task("t2", "c", "App store listing", "done"),
            Task("t3", null, "Call bank", "todo"),
        ),
    )

    private fun titles(q: String) = searchAll(lists, q).map { it.title }

    @Test
    fun `starts-with first, closed last, every word must match`() {
        // starts with "app" wins even though it's done; then campaigns before tasks
        assertEquals(listOf("App store listing", "Develop app", "Write app tests"), titles("app"))
        assertEquals(listOf("Write app tests"), titles("app tests"))
        assertEquals(emptyList(), titles(""))
        assertEquals(emptyList(), titles("zebra"))
    }

    @Test
    fun `grouped campaigns, fronts, tasks, with the line under each`() {
        val groups = groupResults(searchAll(lists, "app"))
        assertEquals(listOf(ResultKind.CAMPAIGN, ResultKind.TASK), groups.map { it.first })
        assertEquals(listOf("Develop app", "Develop app"), groups.last().second.map { it.sub })
        assertEquals("Work", groups.first().second.single().sub)
    }

    @Test
    fun `log targets are live campaigns and open tasks in a campaign`() {
        val withInbox = lists.copy(tasks = lists.tasks + Task("t4", null, "App idea", "todo"))
        assertEquals(listOf("Develop app", "Write app tests"), searchTargets(withInbox, "app").map { it.title })
    }

    @Test
    fun `hints match too`() {
        // "work" is only in the campaign's hint (its front), and the front's own name
        assertEquals(listOf(ResultKind.FRONT, ResultKind.CAMPAIGN), searchAll(lists, "work").map { it.kind })
        assertEquals(listOf("Call bank"), titles("inbox"))
    }
}
