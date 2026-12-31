package dev.garado.renaissance.worklog

import dev.garado.renaissance.api.WorkLogCreate
import dev.garado.renaissance.dates.parseDuration
import java.time.LocalDate

enum class LogType(val label: String) {
    WORK("Work log"),
    JOURNAL("Journal"),
}

data class LogForm(
    val type: LogType = LogType.WORK,
    val campaignId: String? = null,
    val taskId: String? = null,
    val date: LocalDate,
    val duration: String = "",
    val note: String = "",
) {
    // the same rules the server enforces (server/src/service/logs.ts)
    fun create(id: String, today: LocalDate): Result<WorkLogCreate> = runCatching {
        require(date <= today) { "Date can't be in the future" }
        val note = note.trim().ifEmpty { null }
        when (type) {
            LogType.WORK -> {
                requireNotNull(campaignId) { "Pick a campaign or task" }
                WorkLogCreate(id, campaignId, taskId, date.toString(), parseDuration(duration), note)
            }
            LogType.JOURNAL -> {
                requireNotNull(note) { "A journal entry needs a note" }
                WorkLogCreate(id, workedOn = date.toString(), note = note)
            }
        }
    }
}
