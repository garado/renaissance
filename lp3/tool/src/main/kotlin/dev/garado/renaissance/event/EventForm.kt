package dev.garado.renaissance.event

import dev.garado.renaissance.api.CalendarEvent
import dev.garado.renaissance.api.CalendarEventCreate
import dev.garado.renaissance.api.CalendarEventPatch
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

// endDate keeps an event's span when its date changes
data class EventForm(
    val title: String,
    val date: LocalDate,
    val endDate: LocalDate,
    val start: LocalTime,
    val end: LocalTime,
    val allDay: Boolean,
    val notes: String,
) {
    fun withDate(d: LocalDate) = copy(date = d, endDate = endDate.plusDays(d.toEpochDay() - date.toEpochDay()))

    fun patch(etag: String, zone: ZoneId): Result<CalendarEventPatch> = runCatching {
        require(title.isNotBlank()) { "Title is empty" }
        val (s, e) = if (allDay) {
            // a timed event ending at midnight shouldn't gain a day
            val last = if (end == LocalTime.MIDNIGHT && endDate > date) endDate.minusDays(1) else endDate
            date.toString() to maxOf(last, date).toString()
        } else {
            val from = ZonedDateTime.of(date, start, zone).toInstant()
            val to = ZonedDateTime.of(endDate, end, zone).toInstant()
            require(to > from) { "End is before start" }
            from.toString() to to.toString()
        }
        CalendarEventPatch(etag, title.trim(), allDay, s, e, notes)
    }

    fun create(id: String, zone: ZoneId): Result<CalendarEventCreate> =
        patch("", zone).map { CalendarEventCreate(id, it.title, it.allDay, it.start, it.end, it.notes) }
}

fun newEventForm(day: LocalDate): EventForm =
    EventForm("", day, day, LocalTime.of(9, 0), LocalTime.of(10, 0), false, "")

fun eventForm(e: CalendarEvent, zone: ZoneId): EventForm {
    if (e.allDay) {
        val start = LocalDate.parse(e.start)
        return EventForm(e.title, start, LocalDate.parse(e.end), LocalTime.of(9, 0), LocalTime.of(10, 0), true, e.notes)
    }
    val start = Instant.parse(e.start).atZone(zone)
    val end = Instant.parse(e.end).atZone(zone)
    return EventForm(e.title, start.toLocalDate(), end.toLocalDate(), start.toLocalTime(), end.toLocalTime(), false, e.notes)
}

private val TIME = DateTimeFormatter.ofPattern("h:mm a", Locale.US)
private val TIME_INPUT = Regex("""^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m?\.?$|^(\d{1,2})(?::(\d{2}))?$""", RegexOption.IGNORE_CASE)

fun formatTime(t: LocalTime): String = t.format(TIME)

// "9:00 AM", "9am", "9:30 pm", "21:00", "9"
fun parseTime(text: String): LocalTime? {
    val m = TIME_INPUT.matchEntire(text.trim()) ?: return null
    val g = m.groupValues
    return runCatching {
        if (g[3].isNotEmpty()) {
            val h = g[1].toInt()
            require(h in 1..12)
            val pm = g[3].equals("p", ignoreCase = true)
            LocalTime.of(h % 12 + if (pm) 12 else 0, g[2].ifEmpty { "0" }.toInt())
        } else {
            LocalTime.of(g[4].toInt(), g[5].ifEmpty { "0" }.toInt())
        }
    }.getOrNull()
}

// "2026-12-30"
fun parseDate(text: String): LocalDate? = runCatching { LocalDate.parse(text.trim()) }.getOrNull()
