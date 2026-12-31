package dev.garado.renaissance.today

import dev.garado.renaissance.api.CalendarEvent
import dev.garado.renaissance.api.WorkLog
import dev.garado.renaissance.data.AppLists
import dev.garado.renaissance.dates.dueText
import dev.garado.renaissance.dates.entryDays
import dev.garado.renaissance.dates.isPast
import dev.garado.renaissance.dates.period
import dev.garado.renaissance.dates.sortKey
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

// port of itemsFor in web/src/views/Home.svelte

enum class TodayKind { CAMPAIGN, TASK, SUBTASK }

enum class Tick {
    NONE, // campaigns
    STATUS, // a task due or overdue: done <-> todo
    WORKED, // a scheduled task in a campaign: logs work today
    SUBTASK, // ticks the subtask
}

data class TodayItem(
    val key: String,
    val kind: TodayKind,
    val name: String,
    val sub: String,
    val label: String,
    val order: String,
    val done: Boolean = false,
    val tick: Tick = Tick.NONE,
    val taskId: String? = null,
    val campaignId: String? = null,
    val subtaskIndex: Int? = null,
    val status: String? = null,
)

private data class Hit(val label: String, val order: String)

private fun consider(due: String?, scheduled: List<String>, day: LocalDate, overdue: Boolean): Hit? {
    if (overdue && due != null && isPast(due, day)) return Hit(dueText(due, day), "0${sortKey(due)}")
    if (due != null && period(due)?.end == day) return Hit("due", "1")
    if (scheduled.any { day in entryDays(it) }) return Hit("scheduled", "2")
    return null
}

fun todayItems(
    lists: AppLists,
    day: LocalDate,
    todayLogs: List<WorkLog> = emptyList(),
    zone: ZoneId = ZoneId.systemDefault(),
    // overdue items belong on today only
    overdue: Boolean = true,
): List<TodayItem> {
    val out = mutableListOf<TodayItem>()
    val campaigns = lists.campaigns.associateBy { it.id }
    val fronts = lists.fronts.associateBy { it.id }
    val worked = todayLogs.mapNotNull { it.taskId }.toSet()
    fun completedOn(at: String?) = at?.let { runCatching { Instant.parse(it).atZone(zone).toLocalDate() }.getOrNull() }

    for (c in lists.campaigns) {
        val hit = consider(c.dueOn, listOfNotNull(c.scheduledOn), day, overdue) ?: continue
        out += TodayItem(c.id, TodayKind.CAMPAIGN, c.name, fronts[c.frontId]?.name.orEmpty(), hit.label, hit.order, campaignId = c.id)
    }
    for (t in lists.tasks) {
        val doneToday = t.status == "done" && completedOn(t.completedAt) == day
        if (!t.open && !doneToday) continue
        val sub = t.campaignId?.let { campaigns[it]?.name } ?: "Inbox"
        consider(t.dueOn, t.schedule, day, overdue)?.let { hit ->
            val byWork = hit.label == "scheduled" && t.campaignId != null && !doneToday
            out += TodayItem(
                t.id, TodayKind.TASK, t.title, sub, hit.label, hit.order,
                done = doneToday || (byWork && t.id in worked),
                tick = if (byWork) Tick.WORKED else Tick.STATUS,
                taskId = t.id, campaignId = t.campaignId, status = t.status,
            )
        }
        if (!t.open) continue
        t.checklist.forEachIndexed { i, item ->
            val hit = consider(item.dueOn, emptyList(), day, overdue) ?: return@forEachIndexed
            // a ticked subtask stays on its due day only
            if (item.done && hit.label != "due") return@forEachIndexed
            out += TodayItem(
                "${t.id}:$i", TodayKind.SUBTASK, item.text, t.title, hit.label, hit.order,
                done = item.done, tick = Tick.SUBTASK, taskId = t.id, subtaskIndex = i,
            )
        }
    }
    return out.sortedWith(compareBy<TodayItem> { it.done }.thenBy { it.order }.thenBy(String.CASE_INSENSITIVE_ORDER) { it.name })
}

fun todaySummary(items: List<TodayItem>, events: List<CalendarEvent>): String {
    if (items.isEmpty() && events.isEmpty()) return "No tasks or events"
    val done = items.count { it.done }
    return listOfNotNull(
        if (events.isEmpty()) null else "${events.size} ${if (events.size == 1) "event" else "events"}",
        "${items.size - done} pending",
        "$done done",
    ).joinToString(" · ")
}

fun eventsOn(events: List<CalendarEvent>, day: LocalDate, zone: ZoneId): List<CalendarEvent> =
    events.filter { day in it.days(zone) }
        .sortedWith(compareBy<CalendarEvent> { !it.allDay }.thenBy { it.start })

private val CLOCK = DateTimeFormatter.ofPattern("h:mm a", Locale.US)

fun eventWhen(e: CalendarEvent, day: LocalDate, zone: ZoneId): String {
    if (e.allDay) return "all day"
    val start = runCatching { Instant.parse(e.start).atZone(zone) }.getOrNull() ?: return ""
    return if (start.toLocalDate() == day) start.format(CLOCK).lowercase() else ""
}
