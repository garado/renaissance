package dev.garado.renaissance.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class Front(
    val id: String,
    val slug: String,
    val name: String,
    val position: Double,
    @SerialName("last_touched_at") val lastTouchedAt: String? = null,
)
