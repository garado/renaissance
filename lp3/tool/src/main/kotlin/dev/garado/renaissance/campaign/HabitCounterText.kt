package dev.garado.renaissance.campaign

import dev.garado.renaissance.api.Counter
import dev.garado.renaissance.api.Habit
import dev.garado.renaissance.dates.formatMinutes
import java.time.LocalDate
import kotlin.math.roundToInt
import kotlin.math.roundToLong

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

private fun value(c: Counter, n: Double): String =
    if (c.measure == "time") formatMinutes(n.roundToInt()) else num(n)

private fun num(n: Double): String {
    val r = (n * 100).roundToLong() / 100.0
    return if (r == r.toLong().toDouble()) r.toLong().toString() else r.toString()
}

fun habitParts(h: Habit, today: LocalDate): List<String> {
    val from = today.minusDays(6)
    fun recent(days: List<String>) = days.count { runCatching { LocalDate.parse(it) }.getOrNull()?.let { d -> d in from..today } == true }
    val target = maxOf(0, h.perWeek - recent(h.skips))
    return listOf("${recent(h.checks)}/$target last 7 days", if (h.perWeek == 7) "daily" else "${h.perWeek}x a week")
}

fun sentenceCase(s: String): String = s.replaceFirstChar { it.uppercaseChar() }
