package dev.garado.renaissance

import dev.garado.renaissance.api.ServerConfig
import dev.garado.renaissance.api.parsePairUri
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class PairUriTest {

    @Test
    fun `parses url and token`() {
        val r = parsePairUri("renaissance://pair?url=https://renaissance.example.ts.net&token=abc_DEF-123")
        assertEquals(ServerConfig("https://renaissance.example.ts.net", "abc_DEF-123"), r.getOrThrow())
        assertEquals("renaissance.example.ts.net", r.getOrThrow().host)
    }

    @Test
    fun `decodes an encoded url and drops a trailing slash`() {
        val r = parsePairUri("  renaissance://pair?token=t&url=https%3A%2F%2Fhost.ts.net%2F\n")
        assertEquals(ServerConfig("https://host.ts.net", "t"), r.getOrThrow())
    }

    @Test
    fun `keeps a literal plus`() {
        assertEquals("a+b", parsePairUri("renaissance://pair?url=https://h.ts.net&token=a+b").getOrThrow().token)
    }

    @Test
    fun `rejects other codes`() {
        for (text in listOf(
            "otpauth://totp/x?secret=abc",
            "https://renaissance.example.ts.net",
            "renaissance://pair?url=https://host.ts.net",
            "renaissance://pair?token=t",
            "renaissance://pair?url=ftp://host&token=t",
            "renaissance://pair?url=notaurl&token=t",
            "",
        )) {
            assertTrue(parsePairUri(text).isFailure, text)
        }
    }
}
