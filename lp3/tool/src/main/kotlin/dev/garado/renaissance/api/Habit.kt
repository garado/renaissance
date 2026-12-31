package dev.garado.renaissance.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// the fields the app uses from a campaign's habits
@Serializable
data class Habit(
    val id: String,
    val name: String,
    @SerialName("per_week") val perWeek: Int,
    // days in the last 8 weeks, YYYY-MM-DD
    val checks: List<String> = emptyList(),
    val skips: List<String> = emptyList(),
)
