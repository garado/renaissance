package dev.garado.renaissance.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class Habit(
    val id: String,
    val name: String,
    @SerialName("per_week") val perWeek: Int,
    val checks: List<String> = emptyList(),
    val skips: List<String> = emptyList(),
)
