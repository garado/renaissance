package dev.garado.renaissance.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

@Serializable
data class CalendarEventPatch(
    val etag: String,
    val title: String,
    @SerialName("all_day") val allDay: Boolean,
    val start: String,
    val end: String,
    val notes: String,
)

@Serializable
data class CalendarEventCreate(
    val id: String,
    val title: String,
    @SerialName("all_day") val allDay: Boolean,
    val start: String,
    val end: String,
    val notes: String,
)

// the event changed on the calendar server since it was loaded
class EventConflict : Exception("changed elsewhere")

// GET /calendar-events: { configured, events }
@Serializable
internal data class CalendarEvents(val configured: Boolean = false, val events: List<CalendarEvent> = emptyList())

@Serializable
data class CalendarEvent(
    val id: String,
    val title: String = "",
    @SerialName("all_day") val allDay: Boolean = false,
    val start: String,
    val end: String,
    val notes: String = "",
    // sent back on edits and deletes
    val etag: String = "",
    // repeating events are read-only
    val recurring: Boolean = false,
) {
    // a timed event ending at midnight doesn't touch the next day
    fun days(zone: ZoneId): List<LocalDate> {
        val (first, last) = runCatching {
            if (allDay) {
                LocalDate.parse(start) to LocalDate.parse(end)
            } else {
                val s = Instant.parse(start)
                val e = maxOf(s, Instant.parse(end).minusMillis(1))
                s.atZone(zone).toLocalDate() to e.atZone(zone).toLocalDate()
            }
        }.getOrNull() ?: return emptyList()
        return generateSequence(first) { it.plusDays(1) }.takeWhile { it <= last }.take(62).toList()
    }
}
