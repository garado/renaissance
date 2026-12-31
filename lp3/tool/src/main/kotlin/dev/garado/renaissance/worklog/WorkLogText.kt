package dev.garado.renaissance.worklog

import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.WorkLog
import dev.garado.renaissance.dates.formatMinutes
import dev.garado.renaissance.dates.shortDate
import java.time.LocalDate

// journal entries go by their note's first line
fun workLogTitle(log: WorkLog, campaigns: List<Campaign>): String = when {
    log.journal -> log.note?.lineSequence()?.firstOrNull { it.isNotBlank() }?.trim() ?: "Journal entry"
    else -> log.taskTitle ?: campaigns.firstOrNull { it.id == log.campaignId }?.name ?: "Work log"
}

fun workLogParts(log: WorkLog, today: LocalDate): List<String> = listOfNotNull(
    if (log.journal) "Journal" else null,
    log.workedOn?.let { shortDate(it, today) },
    when {
        log.startedAt != null && log.endedAt == null -> "running"
        log.minutes != null -> formatMinutes(log.minutes)
        else -> null
    },
    // "+1 books"
    log.amount?.let { a -> listOfNotNull((if (a > 0) "+" else "") + formatAmount(a), log.counterName?.lowercase()).joinToString(" ") },
)
