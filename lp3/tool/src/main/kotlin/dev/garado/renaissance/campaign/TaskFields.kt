package dev.garado.renaissance.campaign

import dev.garado.renaissance.api.Task
import dev.garado.renaissance.dates.shortDate
import java.time.LocalDate

// label-over-value fields on a task's screen; "-" when unset
data class Field(val label: String, val value: String)

fun taskFields(task: Task, today: LocalDate): List<Field> = listOf(
    Field("Status", statusLabel(task.status)),
    Field("Priority", priorityLabel(task.priority)),
    Field("Scheduled", task.scheduledOn?.let { shortDate(it, today) } ?: "-"),
    Field("Due", task.dueOn?.let { shortDate(it, today) } ?: "-"),
    Field("Repeat", task.repeat?.let { repeatText(it, task.repeatFrom) } ?: "-"),
)

// api value to label, in the order the status screen lists them
val TASK_STATUSES = listOf("todo" to "To do", "started" to "Started", "done" to "Done", "dropped" to "Dropped")

private fun statusLabel(status: String) = TASK_STATUSES.firstOrNull { it.first == status }?.second ?: status

private fun priorityLabel(priority: String?) = when (priority) {
    "high" -> "High"
    "med" -> "Medium"
    "low" -> "Low"
    else -> "-"
}

// "1w" -> "Weekly", "2w" -> "Every 2 weeks" (web/src/lib/repeat.ts), then where it counts from
fun repeatText(repeat: String, from: String?): String {
    val m = Regex("""^(\d+)([dwmy])$""").matchEntire(repeat) ?: return repeat
    val n = m.groupValues[1].toInt()
    val unit = mapOf("d" to "day", "w" to "week", "m" to "month", "y" to "year").getValue(m.groupValues[2])
    val every = when {
        n == 1 && unit == "day" -> "Daily"
        n == 1 -> "${unit.replaceFirstChar { it.uppercaseChar() }}ly"
        else -> "Every $n ${unit}s"
    }
    return when (from) {
        "done" -> "$every, from done"
        "due" -> "$every, from due"
        else -> every
    }
}
