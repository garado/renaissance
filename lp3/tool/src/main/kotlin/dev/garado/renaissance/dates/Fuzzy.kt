package dev.garado.renaissance.dates

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.ChronoUnit

// fuzzy dates: 2027, 2027-Q2, 2027-04, 2027-W04 (ISO week), 2027-04-15.
// port of web/src/lib/fuzzy.ts and dates.ts; keep the two in step.

enum class Precision(val rank: Int) { DAY(0), WEEK(1), MONTH(2), QUARTER(3), YEAR(4) }

data class Period(val precision: Precision, val start: LocalDate, val end: LocalDate, val year: Int)

private val RE = Regex("""^(\d{4})(?:-(?:Q([1-4])|W(\d{2})|(\d{2})(?:-(\d{2}))?))?$""")
private val SHORT = listOf("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")

fun period(value: String): Period? {
    val m = RE.matchEntire(value) ?: return null
    val (y, q, w, mo, d) = m.destructured
    val year = y.toInt()
    if (q.isNotEmpty()) {
        val start = LocalDate.of(year, (q.toInt() - 1) * 3 + 1, 1)
        return Period(Precision.QUARTER, start, start.plusMonths(3).minusDays(1), year)
    }
    if (w.isNotEmpty()) {
        val week = w.toInt()
        val jan4 = LocalDate.of(year, 1, 4)
        val monday = jan4.minusDays((jan4.dayOfWeek.value - DayOfWeek.MONDAY.value).toLong()).plusWeeks((week - 1).toLong())
        if (week < 1 || monday.plusDays(3).year != year) return null
        return Period(Precision.WEEK, monday, monday.plusDays(6), year)
    }
    if (mo.isNotEmpty()) {
        val month = mo.toInt()
        if (month !in 1..12) return null
        if (d.isNotEmpty()) {
            val day = runCatching { LocalDate.of(year, month, d.toInt()) }.getOrNull() ?: return null
            return Period(Precision.DAY, day, day, year)
        }
        val start = LocalDate.of(year, month, 1)
        return Period(Precision.MONTH, start, start.plusMonths(1).minusDays(1), year)
    }
    return Period(Precision.YEAR, LocalDate.of(year, 1, 1), LocalDate.of(year, 12, 31), year)
}

// for sorting: by start, more precise first
fun sortKey(value: String): String = period(value)?.let { "${it.start}|${it.precision.rank}" } ?: value

fun isPast(value: String, today: LocalDate): Boolean {
    val p = period(value) ?: return false
    return p.end < today
}

// "15 jan", "w4", "jan", "Q2", "2030"; with the year when asked
fun compactDate(value: String, withYear: Boolean = false): String {
    val p = period(value) ?: return value
    val y = if (withYear) " ${p.year}" else ""
    return when (p.precision) {
        Precision.YEAR -> p.year.toString()
        Precision.QUARTER -> "Q${value.substring(6)}$y"
        Precision.MONTH -> "${SHORT[p.start.monthValue - 1]}$y"
        Precision.WEEK -> "w${value.substring(6).toInt()}$y"
        Precision.DAY -> "${p.start.dayOfMonth} ${SHORT[p.start.monthValue - 1]}$y"
    }
}

// "2027", "Q2 2027", "april", "week 4, 2027"; days are left to shortDate
private fun fuzzyLabel(value: String, today: LocalDate): String {
    val p = period(value) ?: return value
    val thisYear = p.year == today.year
    return when (p.precision) {
        Precision.YEAR -> p.year.toString()
        Precision.QUARTER -> "Q${value.substring(6)} ${p.year}"
        Precision.MONTH -> p.start.month.name.lowercase() + if (thisYear) "" else " ${p.year}"
        Precision.WEEK -> "week ${value.substring(6).toInt()}" + if (thisYear) "" else ", ${p.year}"
        Precision.DAY -> value
    }
}

fun shortDate(value: String, today: LocalDate): String {
    val p = period(value) ?: return value
    if (p.precision != Precision.DAY) return fuzzyLabel(value, today)
    val n = ChronoUnit.DAYS.between(today, p.start)
    return when {
        n == 0L -> "today"
        n == 1L -> "tomorrow"
        n == -1L -> "yesterday"
        n in 2..6 -> "in ${n}d"
        else -> "${p.start.dayOfMonth} ${SHORT[p.start.monthValue - 1]}" + if (p.year == today.year) "" else " ${p.year}"
    }
}

fun dueText(value: String, today: LocalDate): String {
    val p = period(value) ?: return value
    if (p.precision != Precision.DAY) {
        val label = compactDate(value, p.year != today.year)
        return if (p.end < today) "overdue ($label)" else "due $label"
    }
    val n = ChronoUnit.DAYS.between(today, p.start)
    return when {
        n == 0L -> "due today"
        n == 1L -> "due tomorrow"
        n > 1 -> "due in $n days"
        else -> "overdue ${-n} ${if (n == -1L) "day" else "days"}"
    }
}
