package dev.garado.renaissance

import dev.garado.renaissance.api.CalendarEvent
import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.ChecklistItem
import dev.garado.renaissance.api.Front
import dev.garado.renaissance.api.Habit
import dev.garado.renaissance.api.RunningTimer
import dev.garado.renaissance.api.Task
import dev.garado.renaissance.api.WorkLog
import dev.garado.renaissance.data.AppCache
import dev.garado.renaissance.data.CachedData
import java.io.File
import kotlin.io.path.createTempDirectory
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class AppCacheTest {
    @Test
    fun `round trip, and missing or broken files read as nothing`() {
        val dir = createTempDirectory("cache").toFile()
        val cache = AppCache(File(dir, "cache.json"))
        assertNull(cache.read())

        val data = CachedData(
            serverUrl = "https://renaissance.example.ts.net",
            day = "2026-12-30",
            fronts = listOf(Front("f", "w", "Work", 1.0)),
            campaigns = listOf(Campaign("c", "f", "Develop app", "active", 1.0, habits = listOf(Habit("h", "Walk", 7, listOf("2026-12-29"))))),
            tasks = listOf(Task("t", "c", "Write tests", "todo", checklist = listOf(ChecklistItem(true, "a"), ChecklistItem(false, "b", "2026-12-31")))),
            running = RunningTimer(WorkLog("l", taskId = "t", startedAt = "2026-12-30T10:00:00Z"), "Develop app"),
            events = listOf(CalendarEvent("e", "Standup", false, "2026-12-30T09:00:00Z", "2026-12-30T09:15:00Z")),
            todayLogs = listOf(WorkLog("w", campaignId = "c", workedOn = "2026-12-30")),
        )
        cache.write(data)
        assertEquals(data, cache.read())

        File(dir, "cache.json").writeText("{not json")
        assertNull(cache.read())
        cache.delete()
        assertNull(cache.read())
    }
}
