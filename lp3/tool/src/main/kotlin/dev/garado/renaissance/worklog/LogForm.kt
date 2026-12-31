package dev.garado.renaissance.worklog

import dev.garado.renaissance.api.Counter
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
    val counterId: String? = null,
    val amount: String = "",
) {
    // the same rules the server enforces (server/src/service/logs.ts)
    fun create(id: String, today: LocalDate): Result<WorkLogCreate> = runCatching {
        require(date <= today) { "Date can't be in the future" }
        val note = note.trim().ifEmpty { null }
        when (type) {
            LogType.WORK -> {
                requireNotNull(campaignId) { "Pick a campaign or task" }
                val amount = parseAmount(amount)
                val counterId = if (amount == null) null else requireNotNull(counterId) { "Pick a counter" }
                WorkLogCreate(id, campaignId, taskId, date.toString(), parseDuration(duration), note, counterId, amount)
            }
            LogType.JOURNAL -> {
                requireNotNull(note) { "A journal entry needs a note" }
                WorkLogCreate(id, workedOn = date.toString(), note = note)
            }
        }
    }
}

// counters a log can add an amount to; time counters add up durations on their own
fun countCounters(counters: List<Counter>): List<Counter> = counters.filter { it.measure == "count" }

// blank is none; negative corrects a count; 0 is refused like on the server
fun parseAmount(text: String): Double? {
    val t = text.trim().removePrefix("+")
    if (t.isEmpty()) return null
    val n = requireNotNull(t.toDoubleOrNull()) { "Couldn't read that amount" }
    require(n != 0.0) { "Amount can't be 0" }
    return n
}

// 1, 2.5, -1
fun formatAmount(n: Double): String = if (n % 1.0 == 0.0) n.toLong().toString() else n.toString()
