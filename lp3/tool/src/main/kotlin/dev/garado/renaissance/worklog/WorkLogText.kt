package dev.garado.renaissance.worklog

import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.WorkLog
import dev.garado.renaissance.dates.formatMinutes
import dev.garado.renaissance.dates.shortDate
import java.time.LocalDate

fun workLogTitle(log: WorkLog, campaigns: List<Campaign>): String =
    log.taskTitle ?: campaigns.firstOrNull { it.id == log.campaignId }?.name ?: "Work log"

fun workLogParts(log: WorkLog, today: LocalDate): List<String> = listOfNotNull(
    log.workedOn?.let { shortDate(it, today) },
    when {
        log.endedAt == null -> "running"
        log.minutes != null -> formatMinutes(log.minutes)
        else -> null
    },
)
