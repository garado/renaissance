package dev.garado.renaissance.dates

import java.time.Duration
import java.time.Instant

fun formatMinutes(minutes: Int): String {
    if (minutes <= 0) return "0m"
    val h = minutes / 60
    val m = minutes % 60
    return listOfNotNull(if (h > 0) "${h}h" else null, if (m > 0) "${m}m" else null).joinToString(" ")
}

// "45", "45m", "1.5h", "1h20", "1h 20m" -> minutes; null for empty; throws if not understood
// (web/src/lib/dates.ts parseDuration)
fun parseDuration(text: String): Int? {
    val s = text.trim().lowercase().replace(Regex("\\s+"), "")
    if (s.isEmpty()) return null
    val minutes = Regex("""^(\d+)m?$""").matchEntire(s)?.let { it.groupValues[1].toInt() }
        ?: Regex("""^(\d+(?:\.\d+)?)h$""").matchEntire(s)?.let { Math.round(it.groupValues[1].toDouble() * 60).toInt() }
        ?: Regex("""^(\d+)h(\d+)m?$""").matchEntire(s)?.let { it.groupValues[1].toInt() * 60 + it.groupValues[2].toInt() }
    require(minutes != null && minutes in 1..1440) { "Couldn't read that duration" }
    return minutes
}

fun formatElapsed(startedAt: String, now: Instant): String {
    val start = runCatching { Instant.parse(startedAt) }.getOrNull() ?: return "-"
    val s = Duration.between(start, now).seconds.coerceAtLeast(0)
    return "%d:%02d:%02d".format(s / 3600, (s % 3600) / 60, s % 60)
}
