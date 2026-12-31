package dev.garado.renaissance

import dev.garado.renaissance.api.Task
import dev.garado.renaissance.campaign.Field
import dev.garado.renaissance.campaign.repeatText
import dev.garado.renaissance.campaign.taskFields
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals

class TaskFieldsTest {
    private val today = LocalDate.of(2026, 12, 30)

    @Test
    fun `fields, with - when unset`() {
        val set = Task("a", "c", "x", "started", dueOn = "2027-04", scheduledOn = "2026-12-31", priority = "med", repeat = "2w", repeatFrom = "done")
        assertEquals(
            listOf(
                Field("Status", "Started"), Field("Priority", "Medium"), Field("Scheduled", "tomorrow"),
                Field("Due", "april 2027"), Field("Repeat", "Every 2 weeks, from done"),
            ),
            taskFields(set, today),
        )
        assertEquals(
            listOf(Field("Status", "To do"), Field("Priority", "-"), Field("Scheduled", "-"), Field("Due", "-"), Field("Repeat", "-")),
            taskFields(Task("b", "c", "y", "todo"), today),
        )
    }

    @Test
    fun `repeat wording, as on the web`() {
        assertEquals("Daily", repeatText("1d", null))
        assertEquals("Weekly, from due", repeatText("1w", "due"))
        assertEquals("Monthly", repeatText("1m", null))
        assertEquals("Yearly", repeatText("1y", null))
        assertEquals("Every 3 days", repeatText("3d", null))
    }
}
