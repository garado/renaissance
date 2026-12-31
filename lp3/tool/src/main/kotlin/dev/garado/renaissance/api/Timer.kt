package dev.garado.renaissance.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class WorkLog(
    val id: String,
    @SerialName("task_id") val taskId: String? = null,
    @SerialName("task_title") val taskTitle: String? = null,
    @SerialName("campaign_id") val campaignId: String? = null,
    @SerialName("worked_on") val workedOn: String? = null,
    @SerialName("started_at") val startedAt: String? = null,
    @SerialName("ended_at") val endedAt: String? = null,
    val minutes: Int? = null,
    val version: Int = 1,
    val note: String? = null,
    @SerialName("counter_name") val counterName: String? = null,
    val amount: Double? = null,
) {
    // no campaign: a journal entry
    val journal: Boolean get() = campaignId == null
}

// POST /work-logs; unset fields are left out. no campaign makes it a journal entry.
@Serializable
data class WorkLogCreate(
    val id: String,
    @SerialName("campaign_id") val campaignId: String? = null,
    @SerialName("task_id") val taskId: String? = null,
    @SerialName("worked_on") val workedOn: String,
    val minutes: Int? = null,
    val note: String? = null,
    @SerialName("counter_id") val counterId: String? = null,
    val amount: Double? = null,
)

@Serializable
internal data class WorkLogDelete(val version: Int, val deleted: Boolean = true)

@Serializable
data class RunningTimer(
    val log: WorkLog,
    @SerialName("campaign_name") val campaignName: String = "",
) {
    val name: String get() = log.taskTitle ?: campaignName
}

@Serializable
internal data class TimerResponse(val running: RunningTimer? = null)

@Serializable
internal data class TimerStart(@SerialName("task_id") val taskId: String)
