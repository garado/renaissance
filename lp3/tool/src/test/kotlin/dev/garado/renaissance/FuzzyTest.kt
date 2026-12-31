package dev.garado.renaissance

import dev.garado.renaissance.dates.Precision
import dev.garado.renaissance.dates.compactDate
import dev.garado.renaissance.dates.dueText
import dev.garado.renaissance.dates.period
import dev.garado.renaissance.dates.shortDate
import dev.garado.renaissance.dates.sortKey
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class FuzzyTest {
    private val today = LocalDate.of(2026, 12, 30)

    @Test
    fun `periods`() {
        assertEquals(LocalDate.of(2027, 4, 1) to LocalDate.of(2027, 6, 30), period("2027-Q2")!!.let { it.start to it.end })
        assertEquals(LocalDate.of(2027, 1, 25) to LocalDate.of(2027, 1, 31), period("2027-W04")!!.let { it.start to it.end })
        assertEquals(LocalDate.of(2027, 2, 28), period("2027-02")!!.end)
        assertEquals(Precision.DAY, period("2027-04-15")!!.precision)
        assertEquals(Precision.YEAR, period("2027")!!.precision)
        assertNull(period("2027-02-30"))
        assertNull(period("2027-13"))
        assertEquals(Precision.WEEK, period("2026-W53")!!.precision) // 2026 has 53 iso weeks
        assertNull(period("2027-W53"))
        assertNull(period("soon"))
    }

    @Test
    fun `sort key puts the more precise first on the same start`() {
        assertTrue(sortKey("2027-01-01") < sortKey("2027-01"))
        assertTrue(sortKey("2027-01") < sortKey("2027"))
        assertTrue(sortKey("2026-12") < sortKey("2027-01-01"))
    }

    @Test
    fun `due text, as on the web`() {
        assertEquals("due dec 2027", dueText("2027-12", today))
        assertEquals("due dec", dueText("2026-12", today))
        assertEquals("overdue (nov)", dueText("2026-11", today))
        assertEquals("due today", dueText("2026-12-30", today))
        assertEquals("due tomorrow", dueText("2026-12-31", today))
        assertEquals("due in 5 days", dueText("2027-01-04", today))
        assertEquals("overdue 1 day", dueText("2026-12-29", today))
        assertEquals("overdue 3 days", dueText("2026-12-27", today))
        assertEquals("due Q2 2027", dueText("2027-Q2", today))
        assertEquals("due w4 2027", dueText("2027-W04", today))
    }

    @Test
    fun `short dates`() {
        assertEquals("today", shortDate("2026-12-30", today))
        assertEquals("in 3d", shortDate("2027-01-02", today))
        assertEquals("15 jan 2027", shortDate("2027-01-15", today))
        assertEquals("15 dec", shortDate("2026-12-15", today))
        assertEquals("april 2027", shortDate("2027-04", today))
        assertEquals("week 4, 2027", shortDate("2027-W04", today))
        assertEquals("15 jan", compactDate("2027-01-15"))
    }
}
