package dev.garado.renaissance.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class Counter(
    val id: String,
    val name: String,
    val measure: String,
    val period: String,
    val target: Double? = null,
    @SerialName("window_days") val windowDays: Int? = null,
    val progress: Double = 0.0,
)
