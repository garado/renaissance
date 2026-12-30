package dev.garado.renaissance.api

import io.ktor.client.HttpClient
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.get
import io.ktor.http.HttpStatusCode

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

    fun close() = client.close()
}
