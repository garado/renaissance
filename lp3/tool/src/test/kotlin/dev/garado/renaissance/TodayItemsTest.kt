package dev.garado.renaissance

import dev.garado.renaissance.api.CalendarEvent
import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.ChecklistItem
import dev.garado.renaissance.api.Front
import dev.garado.renaissance.api.Task
import dev.garado.renaissance.data.appLists
import dev.garado.renaissance.dates.entryDays
import dev.garado.renaissance.api.WorkLog
import dev.garado.renaissance.today.Tick
import dev.garado.renaissance.today.todaySummary
import dev.garado.renaissance.today.eventWhen
import dev.garado.renaissance.today.eventsOn
import dev.garado.renaissance.today.todayItems
import java.time.LocalDate
import java.time.ZoneId
import kotlin.test.Test
import kotlin.test.assertEquals

class TodayItemsTest {
    private val day = LocalDate.of(2026, 12, 30)
    private val utc = ZoneId.of("UTC")

    private fun task(id: String, status: String = "todo", due: String? = null, schedule: List<String> = emptyList(), campaign: String? = "c1", checklist: List<ChecklistItem> = emptyList()) =
        Task(id, campaign, id, status, due, schedule.firstOrNull(), checklist, schedule = schedule)

    @Test
    fun `schedule entries`() {
        assertEquals(listOf(day), entryDays("2026-12-30"))
        assertEquals(listOf(LocalDate.of(2026, 12, 28)), entryDays("2026-W53")) // a week shows on its monday
        assertEquals(emptyList(), entryDays("2026-12")) // months don't put a task on a day
        assertEquals(3, entryDays("2026-12-29..2026-12-31").size)
        assertEquals(emptyList(), entryDays("2026-12-31..2026-12-29"))
    }

    @Test
    fun `what today shows, in order`() {
        val fronts = listOf(Front("f1", "admin", "Admin", 1.0))
        val campaigns = listOf(
            Campaign("c1", "f1", "Develop app", "active", 1.0),
            Campaign("c2", "f1", "Taxes", "active", 2.0, dueOn = "2026-12-30"),
            Campaign("c3", "f1", "Old", "done", 3.0, dueOn = "2026-12-01"),
        )
        val tasks = listOf(
            task("Late", due = "2026-12-27"),
            task("Due today", due = "2026-12-30", status = "started"),
            task("In a range", schedule = listOf("2026-12-29..2026-12-31")),
            task("Tomorrow", schedule = listOf("2026-12-31")),
            task("Done late", due = "2026-12-01", status = "done"),
            task("Inbox thing", schedule = listOf("2026-12-30"), campaign = null),
            task("Has subtasks", checklist = listOf(ChecklistItem(false, "Sub due", "2026-12-30"), ChecklistItem(true, "Sub done", "2026-12-30"))),
        )
        val items = todayItems(appLists(fronts, campaigns, tasks), day, zone = utc)
        assertEquals(
            listOf(
                "Late" to "overdue 3 days",
                "Due today" to "due",
                "Sub due" to "due",
                "Taxes" to "due",
                "In a range" to "scheduled",
                "Inbox thing" to "scheduled",
                "Sub done" to "due",
            ),
            items.map { it.name to it.label },
        )
        assertEquals(listOf("Sub done"), items.filter { it.done }.map { it.name })
        assertEquals("Develop app", items.first { it.name == "Late" }.sub)
        assertEquals("Inbox", items.first { it.name == "Inbox thing" }.sub)
        assertEquals("Has subtasks", items.first { it.name == "Sub due" }.sub)
        assertEquals("Admin", items.first { it.name == "Taxes" }.sub)
    }

    @Test
    fun `done today, ticks, and the summary`() {
        val lists = appLists(
            listOf(Front("f1", "admin", "Admin", 1.0)),
            listOf(Campaign("c1", "f1", "Develop app", "active", 1.0)),
            listOf(
                task("Finished", status = "done", due = "2026-12-30").copy(completedAt = "2026-12-30T08:00:00Z"),
                task("Finished last week", status = "done", due = "2026-12-30").copy(completedAt = "2026-12-23T08:00:00Z"),
                task("Worked on", schedule = listOf("2026-12-30")),
                task("Not yet", schedule = listOf("2026-12-30")),
                task("Inbox scheduled", schedule = listOf("2026-12-30"), campaign = null),
            ),
        )
        val logs = listOf(WorkLog("L1", taskId = "Worked on", campaignId = "c1", workedOn = "2026-12-30"))
        val items = todayItems(lists, day, logs, utc).associateBy { it.name }
        assertEquals(setOf("Finished", "Worked on", "Not yet", "Inbox scheduled"), items.keys)
        assertEquals(true to Tick.STATUS, items.getValue("Finished").let { it.done to it.tick })
        assertEquals(true to Tick.WORKED, items.getValue("Worked on").let { it.done to it.tick })
        assertEquals(false to Tick.WORKED, items.getValue("Not yet").let { it.done to it.tick })
        // no campaign to log against, so it ticks done instead, as on the web
        assertEquals(Tick.STATUS, items.getValue("Inbox scheduled").tick)

        val events = listOf(CalendarEvent("a", "Standup", false, "2026-12-30T09:00:00Z", "2026-12-30T09:15:00Z"))
        assertEquals("1 event · 2 pending · 2 done", todaySummary(items.values.toList(), events))
        assertEquals("No tasks or events", todaySummary(emptyList(), emptyList()))
    }

    @Test
    fun `other days leave out overdue items`() {
        val lists = appLists(
            emptyList(),
            listOf(Campaign("c1", "f1", "Develop app", "active", 1.0)),
            listOf(task("Late", due = "2026-12-27"), task("Due then", due = "2027-01-05")),
        )
        val future = LocalDate.of(2027, 1, 5)
        assertEquals(listOf("Late", "Due then"), todayItems(lists, future, zone = utc).map { it.name })
        assertEquals(listOf("Due then"), todayItems(lists, future, zone = utc, overdue = false).map { it.name })
    }

    @Test
    fun `events on a day`() {
        val events = listOf(
            CalendarEvent("a", "Standup", false, "2026-12-30T09:00:00Z", "2026-12-30T09:15:00Z"),
            CalendarEvent("b", "Holiday", true, "2026-12-29", "2026-12-31"),
            CalendarEvent("c", "Late night", false, "2026-12-29T23:00:00Z", "2026-12-30T00:00:00Z"), // ends at midnight
        )
        assertEquals(listOf("Holiday", "Standup"), eventsOn(events, day, utc).map { it.title })
        assertEquals("9:00 am", eventWhen(events[0], day, utc))
        assertEquals("all day", eventWhen(events[1], day, utc))
    }
}
