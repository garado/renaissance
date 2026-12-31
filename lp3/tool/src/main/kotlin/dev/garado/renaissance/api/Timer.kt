package dev.garado.renaissance.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// the fields the app uses from a work log
@Serializable
data class WorkLog(
    val id: String,
    @SerialName("task_id") val taskId: String? = null,
    @SerialName("campaign_id") val campaignId: String? = null,
    @SerialName("started_at") val startedAt: String? = null,
)

// GET /timer and POST /timer/start both answer { running: { log, ... } | null, ... }
@Serializable
internal data class TimerRunning(val log: WorkLog)

@Serializable
internal data class TimerResponse(val running: TimerRunning? = null)

@Serializable
internal data class TimerStart(@SerialName("task_id") val taskId: String)
