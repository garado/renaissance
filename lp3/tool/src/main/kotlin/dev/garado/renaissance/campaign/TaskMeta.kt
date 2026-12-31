package dev.garado.renaissance.campaign

import dev.garado.renaissance.api.Task
import dev.garado.renaissance.dates.dueText
import dev.garado.renaissance.dates.shortDate
import dev.garado.renaissance.dates.sortKey
import java.time.LocalDate

// the line under a task's title: subtasks done/all · scheduled · due
data class TaskMeta(val progress: String?, val parts: List<String>) {
    val isEmpty: Boolean get() = progress == null && parts.isEmpty()
}

fun taskMeta(task: Task, today: LocalDate): TaskMeta {
    val progress = if (task.checklist.isEmpty()) null else "${task.checklist.count { it.done }}/${task.checklist.size}"
    val parts = listOfNotNull(
        task.scheduledOn?.let { shortDate(it, today) },
        task.dueOn?.let { dueText(it, today) },
    )
    return TaskMeta(progress, parts)
}

// a campaign's tasks as the web shows them: dropped left out; started, todo, done;
// then by due date (undated last), priority, title (web/src/lib/priority.ts)
private val STATUS_RANK = mapOf("started" to 0, "todo" to 1, "done" to 2)
private val PRIORITY_RANK = mapOf("high" to 0, "med" to 1, "low" to 3)

fun campaignTasks(campaignId: String, tasks: List<Task>): List<Task> =
    tasks.filter { it.campaignId == campaignId && it.status != "dropped" }
        .sortedWith(
            compareBy<Task> { STATUS_RANK[it.status] ?: 9 }
                .thenBy { it.dueOn == null }
                .thenBy { it.dueOn?.let(::sortKey) }
                .thenBy { PRIORITY_RANK[it.priority] ?: 2 }
                .thenBy(String.CASE_INSENSITIVE_ORDER) { it.title },
        )
