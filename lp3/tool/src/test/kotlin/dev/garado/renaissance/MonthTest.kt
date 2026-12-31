package dev.garado.renaissance

import dev.garado.renaissance.schedule.monthTitle
import dev.garado.renaissance.schedule.monthWeeks
import java.time.YearMonth
import kotlin.test.Test
import kotlin.test.assertEquals

class MonthTest {
    @Test
    fun `december 2026, like the reference`() {
        val weeks = monthWeeks(YearMonth.of(2026, 12))
        assertEquals(5, weeks.size)
        assertEquals(listOf(null, null, 1, 2, 3, 4, 5), weeks[0].map { it?.dayOfMonth })
        assertEquals(listOf(27, 28, 29, 30, 31, null, null), weeks[4].map { it?.dayOfMonth })
        assertEquals("December 2026", monthTitle(YearMonth.of(2026, 12)))
    }

    @Test
    fun `a month starting on sunday has no blanks before it`() {
        val weeks = monthWeeks(YearMonth.of(2026, 2)) // feb 1 2026 is a sunday
        assertEquals(1, weeks[0][0]?.dayOfMonth)
        assertEquals(4, weeks.size)
    }
}
