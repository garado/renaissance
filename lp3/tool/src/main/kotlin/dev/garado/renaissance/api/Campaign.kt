package dev.garado.renaissance.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// the fields the app uses from GET /campaigns; the rest are ignored
@Serializable
data class Campaign(
    val id: String,
    @SerialName("front_id") val frontId: String,
    val name: String,
    val status: String,
    val position: Double,
    @SerialName("due_on") val dueOn: String? = null,
    @SerialName("scheduled_on") val scheduledOn: String? = null,
    // derived on the server
    val dormant: Boolean = false,
    val blocked: Boolean = false,
    // by position; habits are the active ones only
    val counters: List<Counter> = emptyList(),
    val habits: List<Habit> = emptyList(),
) {
    val live: Boolean get() = status != "done" && status != "dropped"
}
