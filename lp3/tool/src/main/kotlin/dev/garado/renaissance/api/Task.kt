package dev.garado.renaissance.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class ChecklistItem(
    val done: Boolean = false,
    val text: String = "",
)

// the fields the app uses from GET /tasks; the rest are ignored
@Serializable
data class Task(
    val id: String,
    @SerialName("campaign_id") val campaignId: String? = null,
    val title: String,
    val status: String,
    @SerialName("due_on") val dueOn: String? = null,
    @SerialName("scheduled_on") val scheduledOn: String? = null,
    val checklist: List<ChecklistItem> = emptyList(),
    // derived on the server
    @SerialName("effective_priority") val priority: String? = null,
    val blocked: Boolean = false,
    val notes: String? = null,
    val repeat: String? = null,
    @SerialName("repeat_from") val repeatFrom: String? = null,
    // sent back on every write (optimistic concurrency)
    val version: Int = 1,
) {
    val open: Boolean get() = status == "todo" || status == "started"
}
