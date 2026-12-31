package dev.garado.renaissance

import dev.garado.renaissance.api.Front
import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals

class FrontJsonTest {

    @Test
    fun `decodes a fronts response, ignoring fields the app doesn't use`() {
        val body = """
            [{"id":"01JFRONT0000000000000000AA","slug":"administrative","name":"Administrative","description":null,
              "status":"active","color":"grey","position":1,"last_touched_at":null,
              "campaign_counts":{"active":2,"next":0,"someday":1,"done":0,"dropped":0},
              "version":3,"created_at":"2026-12-01T00:00:00.000Z","updated_at":"2026-12-01T00:00:00.000Z"}]
        """.trimIndent()
        val fronts = Json { ignoreUnknownKeys = true }.decodeFromString<List<Front>>(body)
        assertEquals(listOf(Front("01JFRONT0000000000000000AA", "administrative", "Administrative", 1.0)), fronts)
    }
}
