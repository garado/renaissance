package dev.garado.renaissance

import dev.garado.renaissance.api.Counter
import dev.garado.renaissance.api.WorkLog
import dev.garado.renaissance.worklog.countCounters
import dev.garado.renaissance.dates.parseDuration
import dev.garado.renaissance.worklog.LogForm
import dev.garado.renaissance.worklog.LogType
import dev.garado.renaissance.worklog.workLogParts
import dev.garado.renaissance.worklog.workLogTitle
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class LogFormTest {
    private val today = LocalDate.of(2026, 12, 30)

    @Test
    fun `durations, as on the web`() {
        assertEquals(45, parseDuration("45"))
        assertEquals(45, parseDuration("45m"))
        assertEquals(90, parseDuration("1.5h"))
        assertEquals(80, parseDuration("1h 20m"))
        assertEquals(80, parseDuration("1h20"))
        assertNull(parseDuration(" "))
        assertTrue(runCatching { parseDuration("soon") }.isFailure)
        assertTrue(runCatching { parseDuration("0") }.isFailure)
        assertTrue(runCatching { parseDuration("25h") }.isFailure)
    }

    @Test
    fun `work logs need a campaign, journal entries a note and no duration`() {
        val work = LogForm(campaignId = "c", taskId = "t", date = today, duration = "1h", note = " ").create("id", today).getOrThrow()
        assertEquals(listOf("c", "t", "2026-12-30", "60"), listOf(work.campaignId, work.taskId, work.workedOn, work.minutes.toString()))
        assertNull(work.note)
        assertTrue(LogForm(date = today).create("id", today).isFailure)

        val journal = LogForm(type = LogType.JOURNAL, campaignId = "c", date = today, duration = "1h", note = "Slept well").create("id", today).getOrThrow()
        assertEquals(listOf(null, null, "Slept well"), listOf(journal.campaignId, journal.minutes, journal.note))
        assertTrue(LogForm(type = LogType.JOURNAL, date = today).create("id", today).isFailure)
        assertTrue(LogForm(type = LogType.JOURNAL, date = today.plusDays(1), note = "x").create("id", today).isFailure)
    }

    @Test
    fun `log rows`() {
        val journal = WorkLog("j", workedOn = "2026-12-30", note = "\nSlept well\nmore")
        assertEquals("Slept well", workLogTitle(journal, emptyList()))
        assertEquals(listOf("Journal", "today"), workLogParts(journal, today))
        val byHand = WorkLog("w", campaignId = "c", taskTitle = "Write", workedOn = "2026-12-29", minutes = 30)
        assertEquals(listOf("yesterday", "30m"), workLogParts(byHand, today)) // not "running"
        val counted = byHand.copy(minutes = null, counterName = "Books", amount = 1.0)
        assertEquals(listOf("yesterday", "+1 books"), workLogParts(counted, today))
        assertEquals("-2.5 books", workLogParts(counted.copy(amount = -2.5), today).last())
    }

    @Test
    fun `amounts count toward a counter`() {
        val base = LogForm(campaignId = "c", date = today, counterId = "n")
        val log = base.copy(amount = "+2").create("id", today).getOrThrow()
        assertEquals("n" to 2.0, log.counterId to log.amount)
        // no amount, no counter
        assertEquals(null to null, base.create("id", today).getOrThrow().let { it.counterId to it.amount })
        assertEquals(-1.5, base.copy(amount = "-1.5").create("id", today).getOrThrow().amount)
        assertTrue(base.copy(amount = "0").create("id", today).isFailure)
        assertTrue(base.copy(amount = "lots").create("id", today).isFailure)
        assertTrue(base.copy(counterId = null, amount = "1").create("id", today).isFailure)
        assertEquals(listOf("n"), countCounters(listOf(Counter("n", "Books", "count", "total"), Counter("t", "Hours", "time", "week"))).map { it.id })
    }
}
