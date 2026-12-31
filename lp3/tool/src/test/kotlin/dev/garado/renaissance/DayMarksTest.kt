package dev.garado.renaissance

import dev.garado.renaissance.api.CalendarEvent
import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.Task
import dev.garado.renaissance.data.appLists
import dev.garado.renaissance.schedule.DayMarks
import dev.garado.renaissance.schedule.dayMarks
import java.time.LocalDate
import java.time.ZoneId
import kotlin.test.Test
import kotlin.test.assertEquals

class DayMarksTest {
    private fun d(day: Int) = LocalDate.of(2026, 12, day)

    @Test
    fun `events get a dot, tasks an asterisk`() {
        val lists = appLists(
            emptyList(),
            listOf(Campaign("c1", "f", "Taxes", "active", 1.0, dueOn = "2026-12-15")),
            listOf(
                Task("t1", "c1", "Range", "todo", schedule = listOf("2026-12-02..2026-12-03")),
                Task("t2", "c1", "Month due", "done", dueOn = "2026-12"),
                Task("t3", "c1", "Dropped", "dropped", dueOn = "2026-12-20"),
            ),
        )
        val events = listOf(CalendarEvent("e", "Dentist", false, "2026-12-15T10:00:00Z", "2026-12-15T11:00:00Z"))
        val marks = dayMarks(lists, events, ZoneId.of("UTC"))

        assertEquals(DayMarks(event = true, task = true), marks[d(15)])
        assertEquals(DayMarks(task = true), marks[d(2)])
        assertEquals(DayMarks(task = true), marks[d(3)])
        assertEquals(DayMarks(task = true), marks[d(31)]) // a month due marks its last day
        assertEquals(null, marks[d(20)])
    }
}
