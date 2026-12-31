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
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

@Serializable
private data class TaskStatusPatch(val status: String, val version: Int)

// error responses: { error: { code, message, details } }; a 409 has details.current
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
            json(Json { ignoreUnknownKeys = true })
        }
    }

    // an authenticated read that data-scope clients may make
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

    // lists below throw on failure
    suspend fun fronts(config: ServerConfig): List<Front> = list(config, "fronts")

    suspend fun campaigns(config: ServerConfig): List<Campaign> = list(config, "campaigns")

    suspend fun tasks(config: ServerConfig): List<Task> = list(config, "tasks")

    private suspend inline fun <reified T> list(config: ServerConfig, path: String): List<T> =
        client.get("${config.url}/api/$path") {
            bearerAuth(config.token)
            expectSuccess = true
        }.body()

    // the running timer, or null. throws on failure.
    suspend fun timer(config: ServerConfig): RunningTimer? =
        client.get("${config.url}/api/timer") {
            bearerAuth(config.token)
            expectSuccess = true
        }.body<TimerResponse>().running

    // the server stops any other running timer first
    suspend fun startTimer(config: ServerConfig, taskId: String): RunningTimer? =
        client.post("${config.url}/api/timer/start") {
            bearerAuth(config.token)
            expectSuccess = true
            contentType(ContentType.Application.Json)
            setBody(TimerStart(taskId))
        }.body<TimerResponse>().running

    // work logs since [from] (YYYY-MM-DD), newest day first. throws on failure.
    suspend fun workLogs(config: ServerConfig, from: String): List<WorkLog> =
        client.get("${config.url}/api/work-logs") {
            bearerAuth(config.token)
            expectSuccess = true
            url.parameters.append("from", from)
        }.body()

    suspend fun stopTimer(config: ServerConfig) {
        client.post("${config.url}/api/timer/stop") {
            bearerAuth(config.token)
            expectSuccess = true
        }
    }

    // PATCH /tasks/{id} with the task's version. if someone else changed it first (409),
    // retries once on top of the current version the server sends back. throws on failure.
    suspend fun setTaskStatus(config: ServerConfig, task: Task, status: String): Task {
        suspend fun send(version: Int) = client.patch("${config.url}/api/tasks/${task.id}") {
            bearerAuth(config.token)
            contentType(ContentType.Application.Json)
            setBody(TaskStatusPatch(status, version))
        }
        val res = send(task.version)
        if (res.status == HttpStatusCode.Conflict) {
            val current = res.body<ErrorBody>().error.details?.current ?: error("conflict")
            return send(current.version).also { check(it.status.isSuccess()) { "HTTP ${it.status.value}" } }.body()
        }
        check(res.status.isSuccess()) { "HTTP ${res.status.value}" }
        return res.body()
    }

    fun close() = client.close()
}
