package dev.garado.renaissance.api

import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.plugins.expectSuccess
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.http.encodeURLPathPart
import io.ktor.client.request.patch
import io.ktor.client.request.post
import io.ktor.client.request.put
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
private data class ErrorInfo(val code: String = "", val message: String = "", val details: ErrorDetails? = null)

@Serializable
private data class EventCursor(@kotlinx.serialization.SerialName("last_seq") val lastSeq: Long)

@Serializable
private data class EventSeq(val seq: Long)

// a failed request, with the server's message when it sent one
class ApiFailure(message: String) : Exception(message)

private suspend fun failure(res: io.ktor.client.statement.HttpResponse): ApiFailure {
    val message = runCatching { res.body<ErrorBody>().error.message }.getOrNull()?.takeIf { it.isNotBlank() }
    return ApiFailure(message ?: "HTTP ${res.status.value}")
}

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

    // the latest change's seq; read before loading, then poll changesAfter
    suspend fun eventCursor(config: ServerConfig): Long =
        client.get("${config.url}/api/events/cursor") {
            bearerAuth(config.token)
            expectSuccess = true
        }.body<EventCursor>().lastSeq

    // whether anything changed after [seq] (anyone's change, this phone's included)
    suspend fun changedSince(config: ServerConfig, seq: Long): Boolean =
        client.get("${config.url}/api/events") {
            bearerAuth(config.token)
            expectSuccess = true
            url.parameters.append("after", seq.toString())
            url.parameters.append("limit", "1")
        }.body<List<EventSeq>>().isNotEmpty()

    // ticks or unticks a habit on a day (YYYY-MM-DD); returns the habit
    suspend fun setHabitCheck(config: ServerConfig, habitId: String, day: String, checked: Boolean): Habit {
        val url = "${config.url}/api/habits/${habitId.encodeURLPathPart()}/checks/$day"
        val res = if (checked) {
            client.put(url) { bearerAuth(config.token) }
        } else {
            client.delete(url) { bearerAuth(config.token) }
        }
        if (!res.status.isSuccess()) throw failure(res)
        return res.body()
    }

    // repeating a create with the same id returns the first one (200)
    suspend fun createCalendarEvent(config: ServerConfig, event: CalendarEventCreate): CalendarEvent {
        val res = client.post("${config.url}/api/calendar-events") {
            bearerAuth(config.token)
            contentType(ContentType.Application.Json)
            setBody(event)
        }
        if (!res.status.isSuccess()) throw failure(res)
        return res.body()
    }

    // throws EventConflict on a 409, else on any failure
    suspend fun updateCalendarEvent(config: ServerConfig, id: String, patch: CalendarEventPatch): CalendarEvent {
        val res = client.patch("${config.url}/api/calendar-events/${id.encodeURLPathPart()}") {
            bearerAuth(config.token)
            contentType(ContentType.Application.Json)
            setBody(patch)
        }
        if (res.status == HttpStatusCode.Conflict) throw EventConflict()
        if (!res.status.isSuccess()) throw failure(res)
        return res.body()
    }

    suspend fun deleteCalendarEvent(config: ServerConfig, event: CalendarEvent) {
        val res = client.delete("${config.url}/api/calendar-events/${event.id.encodeURLPathPart()}") {
            bearerAuth(config.token)
            url.parameters.append("etag", event.etag)
        }
        if (res.status == HttpStatusCode.Conflict) throw EventConflict()
        if (!res.status.isSuccess()) throw failure(res)
    }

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
        createWorkLog(config, WorkLogCreate(ulid(), campaignId, taskId, day))

    // repeating a create with the same id returns the first one (200)
    suspend fun createWorkLog(config: ServerConfig, log: WorkLogCreate): WorkLog {
        val res = client.post("${config.url}/api/work-logs") {
            bearerAuth(config.token)
            contentType(ContentType.Application.Json)
            setBody(log)
        }
        if (!res.status.isSuccess()) throw failure(res)
        return res.body()
    }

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
