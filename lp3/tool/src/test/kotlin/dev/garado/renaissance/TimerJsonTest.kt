package dev.garado.renaissance

import dev.garado.renaissance.api.TimerResponse
import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class TimerJsonTest {
    private val json = Json { ignoreUnknownKeys = true }

    @Test
    fun `running timer`() {
        val body = """
            {"running":{"log":{"id":"L1","task_id":"T1","campaign_id":"C1","worked_on":"2026-12-30",
              "started_at":"2026-12-30T10:00:00.000Z","ended_at":null,"minutes":null,"note":null},
              "campaign_name":"Develop","front_id":"F1"},"resumable":null}
        """.trimIndent()
        assertEquals("T1", json.decodeFromString<TimerResponse>(body).running?.log?.taskId)
    }

    @Test
    fun `no timer`() {
        assertNull(json.decodeFromString<TimerResponse>("""{"running":null,"resumable":null}""").running)
        assertNull(json.decodeFromString<TimerResponse>("""{"running":null,"stopped":null}""").running)
    }
}
