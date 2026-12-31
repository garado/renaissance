package dev.garado.renaissance

import dev.garado.renaissance.api.CalendarEvent
import dev.garado.renaissance.event.eventWhenLines
import java.time.ZoneId
import kotlin.test.Test
import kotlin.test.assertEquals

class EventTextTest {
    private val utc = ZoneId.of("UTC")

    @Test
    fun `like the reference`() {
        val e = CalendarEvent("a", "test", false, "2026-12-30T09:00:00Z", "2026-12-30T10:00:00Z")
        assertEquals(listOf("Wednesday", "December 30, 2026", "9 AM - 10 AM"), eventWhenLines(e, utc))
    }

    @Test
    fun `minutes, all day, ending at midnight, several days`() {
        assertEquals(
            "9:30 AM - 12 AM",
            eventWhenLines(CalendarEvent("a", "", false, "2026-12-30T09:30:00Z", "2026-12-31T00:00:00Z"), utc).last(),
        )
        assertEquals(
            listOf("Wednesday", "December 30, 2026", "All day"),
            eventWhenLines(CalendarEvent("b", "", true, "2026-12-30", "2026-12-30"), utc),
        )
        assertEquals(
            listOf("December 30, 2026 -", "January 2, 2027", "All day"),
            eventWhenLines(CalendarEvent("c", "", true, "2026-12-30", "2027-01-02"), utc),
        )
    }
}
