package dev.garado.renaissance

import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.RunningTimer
import dev.garado.renaissance.api.WorkLog
import dev.garado.renaissance.dates.formatElapsed
import dev.garado.renaissance.dates.formatMinutes
import dev.garado.renaissance.worklog.workLogParts
import dev.garado.renaissance.worklog.workLogTitle
import java.time.Instant
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals

class WorkLogTextTest {
    private val today = LocalDate.of(2026, 12, 30)

    @Test
    fun `clock and durations`() {
        val now = Instant.parse("2026-12-30T11:55:39Z")
        assertEquals("1:55:39", formatElapsed("2026-12-30T10:00:00.000Z", now))
        assertEquals("0:04:07", formatElapsed("2026-12-30T11:51:32Z", now))
        assertEquals("0:00:00", formatElapsed("2026-12-30T12:00:00Z", now)) // clock skew
        assertEquals("-", formatElapsed("garbage", now))
        assertEquals("1h 20m", formatMinutes(80))
        assertEquals("45m", formatMinutes(45))
        assertEquals("2h", formatMinutes(120))
    }

    @Test
    fun `log rows`() {
        val campaigns = listOf(Campaign("c1", "f", "Develop app", "active", 1.0))
        val done = WorkLog("1", "t", "Write tests", "c1", "2026-12-29", "2026-12-29T10:00:00Z", "2026-12-29T11:20:00Z", 80)
        val onCampaign = WorkLog("2", null, null, "c1", "2026-12-30", "2026-12-30T10:00:00Z")
        assertEquals("Write tests", workLogTitle(done, campaigns))
        assertEquals("Develop app", workLogTitle(onCampaign, campaigns))
        assertEquals("Work log", workLogTitle(onCampaign.copy(campaignId = "gone"), campaigns))
        assertEquals(listOf("yesterday", "1h 20m"), workLogParts(done, today))
        assertEquals(listOf("today", "running"), workLogParts(onCampaign, today))
    }

    @Test
    fun `running timer is named by its task, else its campaign`() {
        assertEquals("Write tests", RunningTimer(WorkLog("1", taskTitle = "Write tests"), "Develop app").name)
        assertEquals("Develop app", RunningTimer(WorkLog("1"), "Develop app").name)
    }
}
