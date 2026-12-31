package dev.garado.renaissance

import dev.garado.renaissance.api.CalendarEvents
import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals

class CalendarJsonTest {
    private val json = Json { ignoreUnknownKeys = true; explicitNulls = false }

    @Test
    fun `calendar events come wrapped`() {
        val body = """
            {"configured":true,"events":[{"id":"abc","etag":"\"1\"","title":"Dentist","all_day":false,
              "start":"2026-12-30T10:00:00Z","end":"2026-12-30T11:00:00Z","notes":"","recurring":false}]}
        """.trimIndent()
        assertEquals(listOf("Dentist"), json.decodeFromString<CalendarEvents>(body).events.map { it.title })
        assertEquals(emptyList(), json.decodeFromString<CalendarEvents>("""{"configured":false,"events":[]}""").events)
    }
}
