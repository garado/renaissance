package dev.garado.renaissance.api

import kotlinx.serialization.Serializable

// the fields the app uses from GET /fronts; the rest are ignored
@Serializable
data class Front(
    val id: String,
    val slug: String,
    val name: String,
    val position: Double,
)
