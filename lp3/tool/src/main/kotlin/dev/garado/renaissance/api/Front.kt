package dev.garado.renaissance.api

import kotlinx.serialization.Serializable

@Serializable
data class Front(
    val id: String,
    val slug: String,
    val name: String,
    val position: Double,
)
