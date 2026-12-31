package dev.garado.renaissance.api

import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.plugins.expectSuccess
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.get
import io.ktor.client.request.patch
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.http.isSuccess
import io.ktor.serialization.kotlinx.json.json
import dev.garado.renaissance.data.ulid
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

@Serializable
private data class ErrorBody(val error: ErrorInfo)

@Serializable
private data class ErrorInfo(val code: String = "", val details: ErrorDetails? = null)

@Serializable
private data class ErrorDetails(val current: Task? = null)

enum class ConnectionStatus(val label: String) {
    UNPAIRED("Not connected"),
    CHECKING("Checking"),
    CONNECTED("Connected"),
    UNAUTHORIZED("Token rejected"),
    UNREACHABLE("Unreachable"),
}

class Api {
    private val client = HttpClient(OkHttp) {
        install(HttpTimeout) {
            requestTimeoutMillis = 10_000
            connectTimeoutMillis = 10_000
        }
        install(ContentNegotiation) {
            // leave unset patch fields out
            json(Json { ignoreUnknownKeys = true; explicitNulls = false })
        }
    }

    suspend fun check(config: ServerConfig): ConnectionStatus = try {
        val res = client.get("${config.url}/api/fronts") { bearerAuth(config.token) }
        when (res.status) {
            HttpStatusCode.OK -> ConnectionStatus.CONNECTED
            HttpStatusCode.Unauthorized, HttpStatusCode.Forbidden -> ConnectionStatus.UNAUTHORIZED
            else -> ConnectionStatus.UNREACHABLE
        }
    } catch (e: Exception) {
        ConnectionStatus.UNREACHABLE
    }

    suspend fun fronts(config: ServerConfig): List<Front> = list(config, "fronts")

    suspend fun campaigns(config: ServerConfig): List<Campaign> = list(config, "campaigns")

    suspend fun tasks(config: ServerConfig): List<Task> = list(config, "tasks")

    private suspend inline fun <reified T> list(config: ServerConfig, path: String): List<T> =
        client.get("${config.url}/api/$path") {
            bearerAuth(config.token)
            expectSuccess = true
        }.body()

    suspend fun timer(config: ServerConfig): RunningTimer? =
        client.get("${config.url}/api/timer") {
            bearerAuth(config.token)
            expectSuccess = true
        }.body<TimerResponse>().running

    suspend fun startTimer(config: ServerConfig, taskId: String): RunningTimer? =
        client.post("${config.url}/api/timer/start") {
            bearerAuth(config.token)
            expectSuccess = true
            contentType(ContentType.Application.Json)
            setBody(TimerStart(taskId))
        }.body<TimerResponse>().running

    suspend fun workLogs(config: ServerConfig, from: String): List<WorkLog> =
        client.get("${config.url}/api/work-logs") {
            bearerAuth(config.token)
            expectSuccess = true
            url.parameters.append("from", from)
        }.body()

    suspend fun calendarEvents(config: ServerConfig, from: String, to: String): List<CalendarEvent> =
        client.get("${config.url}/api/calendar-events") {
            bearerAuth(config.token)
            expectSuccess = true
            url.parameters.append("from", from)
            url.parameters.append("to", to)
        }.body<CalendarEvents>().events

    suspend fun stopTimer(config: ServerConfig) {
        client.post("${config.url}/api/timer/stop") {
            bearerAuth(config.token)
            expectSuccess = true
        }
    }

    // on a 409, retries once on the current task
    suspend fun patchTask(config: ServerConfig, task: Task, change: (Task) -> TaskPatch): Task {
        suspend fun send(t: Task) = client.patch("${config.url}/api/tasks/${task.id}") {
            bearerAuth(config.token)
            contentType(ContentType.Application.Json)
            setBody(change(t))
        }
        val res = send(task)
        if (res.status == HttpStatusCode.Conflict) {
            val current = res.body<ErrorBody>().error.details?.current ?: error("conflict")
            return send(current).also { check(it.status.isSuccess()) { "HTTP ${it.status.value}" } }.body()
        }
        check(res.status.isSuccess()) { "HTTP ${res.status.value}" }
        return res.body()
    }

    suspend fun logWork(config: ServerConfig, campaignId: String, taskId: String, day: String): WorkLog =
        client.post("${config.url}/api/work-logs") {
            bearerAuth(config.token)
            expectSuccess = true
            contentType(ContentType.Application.Json)
            setBody(WorkLogCreate(ulid(), campaignId, taskId, day))
        }.body()

    suspend fun deleteWorkLog(config: ServerConfig, log: WorkLog) {
        client.patch("${config.url}/api/work-logs/${log.id}") {
            bearerAuth(config.token)
            expectSuccess = true
            contentType(ContentType.Application.Json)
            setBody(WorkLogDelete(log.version))
        }
    }

    fun close() = client.close()
}
