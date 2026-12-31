package dev.garado.renaissance

import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.Habit
import dev.garado.renaissance.habits.HabitState
import dev.garado.renaissance.habits.habitItem
import dev.garado.renaissance.habits.habitItems
import dev.garado.renaissance.habits.habitSummary
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals

class HabitWeekTest {
    // wednesday; the week is mon 28 dec .. sun 3 jan
    private val wed = LocalDate.of(2026, 12, 30)
    private val c = Campaign("c", "f", "Health", "active", 1.0)

    private fun state(perWeek: Int, checks: List<String> = emptyList(), skips: List<String> = emptyList(), today: LocalDate = wed) =
        habitItem(Habit("h", "x", perWeek, checks, skips), c, today).state

    @Test
    fun `daily habits are due today until ticked`() {
        assertEquals(HabitState.TODAY, state(7, listOf("2026-12-28", "2026-12-29")))
        assertEquals(HabitState.WEEK, state(7, listOf("2026-12-28", "2026-12-29", "2026-12-30")))
    }

    @Test
    fun `weekly habits have slack until they don't`() {
        // 3 a week, none yet: 4 days left after wednesday, so there's room
        assertEquals(HabitState.WEEK, state(3))
        // 3 a week, none yet, on saturday: only sunday left after today, so it's due today
        assertEquals(HabitState.TODAY, state(3, today = LocalDate.of(2027, 1, 2)))
        // last week's checks don't count
        assertEquals(HabitState.WEEK, state(3, listOf("2026-12-21", "2026-12-22", "2026-12-23")))
    }

    @Test
    fun `met, and skips lower the target`() {
        assertEquals(HabitState.DONE, state(2, listOf("2026-12-28", "2026-12-29")))
        assertEquals(HabitState.DONE, state(2, listOf("2026-12-28"), skips = listOf("2026-12-29")))
    }

    @Test
    fun `summary and order`() {
        val campaign = c.copy(habits = listOf(
            Habit("a", "Walk", 7),
            Habit("b", "Read", 3),
            Habit("d", "Floss", 1, listOf("2026-12-28")),
        ))
        val items = habitItems(listOf(campaign), wed)
        assertEquals(listOf("Walk", "Read", "Floss"), items.map { it.habit.name })
        assertEquals("1 due today · 1 due this week · 1 done", habitSummary(items))
        assertEquals("None", habitSummary(emptyList()))
    }
}
