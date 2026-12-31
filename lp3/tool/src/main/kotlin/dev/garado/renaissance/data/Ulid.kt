package dev.garado.renaissance.data

import java.security.SecureRandom

// same format as server/src/ulid.ts
private const val ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
private val random = SecureRandom()

fun ulid(now: Long = System.currentTimeMillis()): String {
    val out = StringBuilder()
    var t = now
    repeat(10) {
        out.insert(0, ALPHABET[(t % 32).toInt()])
        t /= 32
    }
    val bytes = ByteArray(16).also(random::nextBytes)
    for (b in bytes) out.append(ALPHABET[(b.toInt() and 0xff) % 32])
    return out.toString()
}
