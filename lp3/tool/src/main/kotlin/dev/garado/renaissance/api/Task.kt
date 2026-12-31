@file:OptIn(ExperimentalSerializationApi::class)

package dev.garado.renaissance.api

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// a patch replaces the whole checklist, so keep every field
@Serializable
data class ChecklistItem(
    @EncodeDefault val done: Boolean = false,
    @EncodeDefault val text: String = "",
    @SerialName("due_on") val dueOn: String? = null,
    val sensitive: Boolean = false,
)

@Serializable
data class Task(
    val id: String,
    @SerialName("campaign_id") val campaignId: String? = null,
    val title: String,
    val status: String,
    @SerialName("due_on") val dueOn: String? = null,
    @SerialName("scheduled_on") val scheduledOn: String? = null,
    val checklist: List<ChecklistItem> = emptyList(),
    @SerialName("effective_priority") val priority: String? = null,
    val blocked: Boolean = false,
    val notes: String? = null,
    val repeat: String? = null,
    @SerialName("repeat_from") val repeatFrom: String? = null,
    val version: Int = 1,
    val schedule: List<String> = emptyList(),
    @SerialName("completed_at") val completedAt: String? = null,
    @SerialName("updated_at") val updatedAt: String = "",
) {
    val open: Boolean get() = status == "todo" || status == "started"
}

@Serializable
data class TaskPatch(
    val version: Int,
    val status: String? = null,
    val checklist: List<ChecklistItem>? = null,
)
