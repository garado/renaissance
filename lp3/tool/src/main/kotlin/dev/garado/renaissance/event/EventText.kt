package dev.garado.renaissance.event

import dev.garado.renaissance.api.CalendarEvent
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

private val WEEKDAY = DateTimeFormatter.ofPattern("EEEE", Locale.US)
private val DATE = DateTimeFormatter.ofPattern("MMMM d, yyyy", Locale.US)
private val HOUR = DateTimeFormatter.ofPattern("h a", Locale.US)
private val HOUR_MINUTE = DateTimeFormatter.ofPattern("h:mm a", Locale.US)

// "9 AM", "9:30 AM"
private fun clock(t: ZonedDateTime) = t.format(if (t.minute == 0) HOUR else HOUR_MINUTE)

fun eventWhenLines(e: CalendarEvent, zone: ZoneId): List<String> {
    return runCatching {
        if (e.allDay) {
            val start = LocalDate.parse(e.start)
            val end = LocalDate.parse(e.end)
            if (start == end) {
                listOf(start.format(WEEKDAY), start.format(DATE), "All day")
            } else {
                listOf("${start.format(DATE)} -", end.format(DATE), "All day")
            }
        } else {
            val start = Instant.parse(e.start).atZone(zone)
            val end = Instant.parse(e.end).atZone(zone)
            if (start.toLocalDate() == end.minusNanos(1).toLocalDate()) {
                listOf(start.format(WEEKDAY), start.format(DATE), "${clock(start)} - ${clock(end)}")
            } else {
                listOf("${start.format(DATE)}, ${clock(start)} -", "${end.format(DATE)}, ${clock(end)}")
            }
        }
    }.getOrDefault(emptyList())
}
