package dev.garado.renaissance.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// the fields the app uses from GET /tasks; the rest are ignored
@Serializable
data class Task(
    val id: String,
    @SerialName("campaign_id") val campaignId: String? = null,
    val title: String,
    val status: String,
    @SerialName("due_on") val dueOn: String? = null,
) {
    val open: Boolean get() = status == "todo" || status == "started"
}
