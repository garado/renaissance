package dev.garado.renaissance.dates

import java.time.Duration
import java.time.Instant

// "1h 20m", "45m", "0m" (web/src/lib/dates.ts formatDuration)
fun formatMinutes(minutes: Int): String {
    if (minutes <= 0) return "0m"
    val h = minutes / 60
    val m = minutes % 60
    return listOfNotNull(if (h > 0) "${h}h" else null, if (m > 0) "${m}m" else null).joinToString(" ")
}

// a running timer's clock: "1:55:39", "0:04:07"
fun formatElapsed(startedAt: String, now: Instant): String {
    val start = runCatching { Instant.parse(startedAt) }.getOrNull() ?: return "-"
    val s = Duration.between(start, now).seconds.coerceAtLeast(0)
    return "%d:%02d:%02d".format(s / 3600, (s % 3600) / 60, s % 60)
}
