package dev.garado.renaissance

import dev.garado.renaissance.api.CalendarEvent
import dev.garado.renaissance.event.eventForm
import dev.garado.renaissance.event.formatTime
import dev.garado.renaissance.event.newEventForm
import dev.garado.renaissance.event.parseDate
import dev.garado.renaissance.event.parseTime
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class EventFormTest {
    private val utc = ZoneId.of("UTC")

    @Test
    fun `times`() {
        assertEquals(LocalTime.of(9, 0), parseTime("9:00 AM"))
        assertEquals(LocalTime.of(9, 0), parseTime("9am"))
        assertEquals(LocalTime.of(21, 30), parseTime("9:30 pm"))
        assertEquals(LocalTime.of(0, 15), parseTime("12:15 a.m."))
        assertEquals(LocalTime.of(12, 0), parseTime("12pm"))
        assertEquals(LocalTime.of(21, 0), parseTime("21:00"))
        assertNull(parseTime("13pm"))
        assertNull(parseTime("25:00"))
        assertNull(parseTime("soon"))
        assertEquals("9:00 AM", formatTime(LocalTime.of(9, 0)))
        assertEquals(LocalDate.of(2026, 12, 30), parseDate(" 2026-12-30 "))
        assertNull(parseDate("dec 30"))
    }

    @Test
    fun `timed event round trip, moving the date keeps the span`() {
        val e = CalendarEvent("a", "test", false, "2026-12-30T09:00:00Z", "2026-12-30T10:00:00Z", etag = "\"1\"")
        val form = eventForm(e, utc).withDate(LocalDate.of(2027, 1, 4))
        val patch = form.patch(e.etag, utc).getOrThrow()
        assertEquals("2027-01-04T09:00:00Z", patch.start)
        assertEquals("2027-01-04T10:00:00Z", patch.end)
        assertEquals(false, patch.allDay)
        assertEquals("\"1\"", patch.etag)
    }

    @Test
    fun `new event on a day`() {
        val form = newEventForm(LocalDate.of(2027, 1, 4)).copy(title = "Dentist")
        val create = form.create("01KDP0000000000000000000AA", utc).getOrThrow()
        assertEquals("2027-01-04T09:00:00Z" to "2027-01-04T10:00:00Z", create.start to create.end)
        assertEquals("Dentist", create.title)
        assertTrue(newEventForm(LocalDate.of(2027, 1, 4)).create("x", utc).isFailure) // no title yet
    }

    @Test
    fun `all day, and bad input`() {
        val e = CalendarEvent("a", "test", false, "2026-12-30T09:00:00Z", "2026-12-31T00:00:00Z")
        val allDay = eventForm(e, utc).copy(allDay = true).patch("x", utc).getOrThrow()
        assertEquals("2026-12-30" to "2026-12-30", allDay.start to allDay.end) // ending at midnight doesn't add a day

        val backwards = eventForm(e, utc).copy(end = LocalTime.of(8, 0), endDate = LocalDate.of(2026, 12, 30))
        assertTrue(backwards.patch("x", utc).isFailure)
        assertTrue(eventForm(e, utc).copy(title = " ").patch("x", utc).isFailure)
    }
}
