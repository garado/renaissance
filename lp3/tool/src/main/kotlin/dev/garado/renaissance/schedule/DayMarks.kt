package dev.garado.renaissance.schedule

import dev.garado.renaissance.api.CalendarEvent
import dev.garado.renaissance.data.AppLists
import dev.garado.renaissance.dates.entryDays
import dev.garado.renaissance.dates.period
import java.time.LocalDate
import java.time.ZoneId

data class DayMarks(val event: Boolean = false, val task: Boolean = false)

// tasks and campaigns mark the day they're due (a fuzzy due date's last day) and each day they're scheduled
fun dayMarks(lists: AppLists?, events: List<CalendarEvent>, zone: ZoneId): Map<LocalDate, DayMarks> {
    val eventDays = events.flatMap { it.days(zone) }.toSet()
    val taskDays = mutableSetOf<LocalDate>()
    fun due(value: String?) = value?.let { period(it)?.end }?.let { taskDays += it }
    fun scheduled(values: List<String>) = values.forEach { taskDays += entryDays(it) }
    if (lists != null) {
        for (c in lists.campaigns) {
            due(c.dueOn)
            scheduled(listOfNotNull(c.scheduledOn))
        }
        for (t in lists.tasks) {
            if (t.status == "dropped") continue
            due(t.dueOn)
            scheduled(t.schedule)
        }
    }
    return (eventDays + taskDays).associateWith { DayMarks(event = it in eventDays, task = it in taskDays) }
}
