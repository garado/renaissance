package dev.garado.renaissance.schedule

import java.time.LocalDate
import java.time.YearMonth
import java.time.format.TextStyle
import java.util.Locale

// sunday first, as LightOS's calendar
val WEEKDAY_INITIALS = listOf("S", "M", "T", "W", "T", "F", "S")

// the month's days in week rows of 7; null before the 1st and after the last day
fun monthWeeks(month: YearMonth): List<List<LocalDate?>> {
    val lead = month.atDay(1).dayOfWeek.value % 7
    val cells = List(lead) { null } + (1..month.lengthOfMonth()).map { month.atDay(it) }
    return cells.chunked(7).map { it + List(7 - it.size) { null } }
}

fun monthTitle(month: YearMonth): String =
    "${month.month.getDisplayName(TextStyle.FULL, Locale.US)} ${month.year}"
