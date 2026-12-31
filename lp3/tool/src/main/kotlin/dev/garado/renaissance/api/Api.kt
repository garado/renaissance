package dev.garado.renaissance.api

import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.plugins.expectSuccess
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.get
import io.ktor.http.HttpStatusCode
import io.ktor.serialization.kotlinx.json.json
import kotlinx.serialization.json.Json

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

    fun close() = client.close()
}
