package dev.garado.renaissance

import dev.garado.renaissance.api.Counter
import dev.garado.renaissance.api.Habit
import dev.garado.renaissance.campaign.counterParts
import dev.garado.renaissance.campaign.habitParts
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals

class HabitCounterTextTest {
    private val today = LocalDate.of(2026, 12, 30)

    @Test
    fun `counters, as on the web`() {
        assertEquals(listOf("7 / 12", "this year"), counterParts(Counter("a", "books", "count", "year", 12.0, null, 7.0)))
        assertEquals(listOf("3"), counterParts(Counter("b", "km", "count", "total", null, null, 3.0)))
        assertEquals(listOf("2.5 / 10", "last 14 days"), counterParts(Counter("c", "km", "count", "rolling", 10.0, 14, 2.5)))
        assertEquals(listOf("1h 20m / 2h", "this week"), counterParts(Counter("d", "guitar", "time", "week", 120.0, null, 80.0)))
        assertEquals(listOf("0m", "this month"), counterParts(Counter("e", "guitar", "time", "month", null, null, 0.0)))
    }

    @Test
    fun `habits count the last 7 days, skips lower the target`() {
        val h = Habit("h", "Skincare", 5, checks = listOf("2026-12-30", "2026-12-28", "2026-12-24", "2026-12-20"), skips = listOf("2026-12-29"))
        assertEquals(listOf("3/4 last 7 days", "5x a week"), habitParts(h, today))
        assertEquals(listOf("0/7 last 7 days", "daily"), habitParts(Habit("d", "Walk", 7), today))
    }
}
