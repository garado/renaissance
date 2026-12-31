package dev.garado.renaissance.campaign

import dev.garado.renaissance.api.Counter
import dev.garado.renaissance.api.Habit
import java.time.LocalDate
import kotlin.math.roundToInt
import kotlin.math.roundToLong

// counter and habit wording, as on the web (web/src/lib/counters.ts, habits.ts)

fun counterParts(c: Counter): List<String> {
    val count = if (c.target != null) "${value(c, c.progress)} / ${value(c, c.target)}" else value(c, c.progress)
    return listOfNotNull(count, periodText(c))
}

private fun periodText(c: Counter): String? = when (c.period) {
    "week" -> "this week"
    "month" -> "this month"
    "year" -> "this year"
    "rolling" -> "last ${c.windowDays} days"
    else -> null
}

// 7, 2.5, or 1h 20m for time counters (minutes)
private fun value(c: Counter, n: Double): String =
    if (c.measure == "time") duration(n.roundToInt()) else num(n)

private fun num(n: Double): String {
    val r = (n * 100).roundToLong() / 100.0
    return if (r == r.toLong().toDouble()) r.toLong().toString() else r.toString()
}

private fun duration(minutes: Int): String {
    if (minutes <= 0) return "0m"
    val h = minutes / 60
    val m = minutes % 60
    return listOfNotNull(if (h > 0) "${h}h" else null, if (m > 0) "${m}m" else null).joinToString(" ")
}

fun habitParts(h: Habit, today: LocalDate): List<String> {
    val from = today.minusDays(6)
    fun recent(days: List<String>) = days.count { runCatching { LocalDate.parse(it) }.getOrNull()?.let { d -> d in from..today } == true }
    val target = maxOf(0, h.perWeek - recent(h.skips))
    return listOf("${recent(h.checks)}/$target last 7 days", if (h.perWeek == 7) "daily" else "${h.perWeek}x a week")
}

// names are stored lowercase ("books"); rows show them in sentence case
fun sentenceCase(s: String): String = s.replaceFirstChar { it.uppercaseChar() }
