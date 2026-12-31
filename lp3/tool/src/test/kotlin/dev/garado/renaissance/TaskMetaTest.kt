package dev.garado.renaissance

import dev.garado.renaissance.api.ChecklistItem
import dev.garado.renaissance.api.Task
import dev.garado.renaissance.campaign.TaskMeta
import dev.garado.renaissance.campaign.campaignTasks
import dev.garado.renaissance.campaign.taskMeta
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals

class TaskMetaTest {
    private val today = LocalDate.of(2026, 12, 30)
    private fun task(
        id: String, status: String = "todo", due: String? = null, scheduled: String? = null,
        checklist: List<Boolean> = emptyList(), priority: String? = null, campaign: String = "c", title: String = id,
    ) = Task(id, campaign, title, status, due, scheduled, checklist.map { ChecklistItem(it) }, priority)

    @Test
    fun `like the screenshot`() {
        val t = task("a", scheduled = "2026-12-30", due = "2027-01-04", checklist = listOf(true, true, false, false, false, false))
        assertEquals(TaskMeta("2/6", listOf("today", "due in 5 days")), taskMeta(t, today))
        assertEquals(TaskMeta(null, listOf("26 dec")), taskMeta(task("b", scheduled = "2026-12-26"), today))
    }

    @Test
    fun `order is started, todo, done, then due, priority, title, without dropped or other campaigns`() {
        val tasks = listOf(
            task("done", status = "done", due = "2026-01-01"),
            task("undated"),
            task("later", due = "2027-03"),
            task("sooner", due = "2027-01-02"),
            task("sooner-high", due = "2027-01-02", priority = "high"),
            task("started", status = "started"),
            task("dropped", status = "dropped"),
            task("elsewhere", campaign = "x"),
        )
        assertEquals(
            listOf("started", "sooner-high", "sooner", "later", "undated", "done"),
            campaignTasks("c", tasks).map { it.id },
        )
    }
}
