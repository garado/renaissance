package dev.garado.renaissance.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class Campaign(
    val id: String,
    @SerialName("front_id") val frontId: String,
    val name: String,
    val status: String,
    val position: Double,
    @SerialName("due_on") val dueOn: String? = null,
    @SerialName("scheduled_on") val scheduledOn: String? = null,
    val dormant: Boolean = false,
    val blocked: Boolean = false,
    val counters: List<Counter> = emptyList(),
    val habits: List<Habit> = emptyList(),
    val priority: String? = null,
    @SerialName("updated_at") val updatedAt: String = "",
) {
    val live: Boolean get() = status != "done" && status != "dropped"
}
