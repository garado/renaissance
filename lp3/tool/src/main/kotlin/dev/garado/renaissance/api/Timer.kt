package dev.garado.renaissance.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// the fields the app uses from a work log
@Serializable
data class WorkLog(
    val id: String,
    @SerialName("task_id") val taskId: String? = null,
    @SerialName("task_title") val taskTitle: String? = null,
    @SerialName("campaign_id") val campaignId: String? = null,
    @SerialName("worked_on") val workedOn: String? = null,
    // set for logs made with the timer; minutes is null while it runs
    @SerialName("started_at") val startedAt: String? = null,
    @SerialName("ended_at") val endedAt: String? = null,
    val minutes: Int? = null,
)

// GET /timer and POST /timer/start both answer { running: { log, campaign_name, ... } | null, ... }
@Serializable
data class RunningTimer(
    val log: WorkLog,
    @SerialName("campaign_name") val campaignName: String = "",
) {
    // what the log is for: its task, else its campaign
    val name: String get() = log.taskTitle ?: campaignName
}

@Serializable
internal data class TimerResponse(val running: RunningTimer? = null)

@Serializable
internal data class TimerStart(@SerialName("task_id") val taskId: String)
