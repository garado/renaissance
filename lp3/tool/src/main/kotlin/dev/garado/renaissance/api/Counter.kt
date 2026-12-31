package dev.garado.renaissance.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// the fields the app uses from a campaign's counters
@Serializable
data class Counter(
    val id: String,
    val name: String,
    val measure: String,
    val period: String,
    val target: Double? = null,
    @SerialName("window_days") val windowDays: Int? = null,
    // sum in the current period, from the server
    val progress: Double = 0.0,
)
