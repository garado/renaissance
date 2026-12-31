package dev.garado.renaissance.habits

import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.Habit
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.TemporalAdjusters

// weeks run monday to sunday; a skipped day lowers that week's target (web/src/lib/habits.ts)

enum class HabitState { TODAY, WEEK, DONE }

data class HabitItem(
    val habit: Habit,
    val campaign: Campaign,
    val checks: Int,
    val target: Int,
    val tickedToday: Boolean,
    val state: HabitState,
)

fun habitItem(habit: Habit, campaign: Campaign, today: LocalDate): HabitItem {
    val monday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
    val sunday = monday.plusDays(6)
    fun inWeek(days: List<String>) = days.mapNotNull { runCatching { LocalDate.parse(it) }.getOrNull() }.filter { it in monday..sunday }
    val checks = inWeek(habit.checks)
    val target = maxOf(0, habit.perWeek - inWeek(habit.skips).size)
    val tickedToday = today in checks
    val daysAfterToday = sunday.toEpochDay() - today.toEpochDay()
    val state = when {
        checks.size >= target -> HabitState.DONE
        // it can't be put off: the days left after today aren't enough
        !tickedToday && target - checks.size > daysAfterToday -> HabitState.TODAY
        else -> HabitState.WEEK
    }
    return HabitItem(habit, campaign, checks.size, target, tickedToday, state)
}

// every active habit of every live campaign: due today first, then this week, then done; then by name
fun habitItems(campaigns: List<Campaign>, today: LocalDate): List<HabitItem> =
    campaigns.flatMap { c -> c.habits.map { habitItem(it, c, today) } }
        .sortedWith(compareBy<HabitItem> { it.state.ordinal }.thenBy(String.CASE_INSENSITIVE_ORDER) { it.habit.name })

// "1 due today · 2 due this week · 2 done", or "None"
fun habitSummary(items: List<HabitItem>): String {
    if (items.isEmpty()) return "None"
    fun count(s: HabitState) = items.count { it.state == s }
    return "${count(HabitState.TODAY)} due today · ${count(HabitState.WEEK)} due this week · ${count(HabitState.DONE)} done"
}
