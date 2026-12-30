package dev.garado.renaissance.api

import java.net.URI
import java.net.URLDecoder

data class ServerConfig(val url: String, val token: String) {
    val host: String get() = runCatching { URI(url).host }.getOrNull() ?: url
}

// pairing payload: renaissance://pair?url=<server url>&token=<bearer token>
fun parsePairUri(text: String): Result<ServerConfig> = runCatching {
    val uri = runCatching { URI(text.trim()) }.getOrElse { throw IllegalArgumentException("Not a Renaissance code") }
    require(uri.scheme.equals("renaissance", ignoreCase = true) && uri.host.equals("pair", ignoreCase = true)) {
        "Not a Renaissance code"
    }
    val params = (uri.rawQuery ?: "").split("&")
        .filter { it.isNotEmpty() }
        .associate {
            val (k, v) = it.split("=", limit = 2).let { p -> p[0] to p.getOrElse(1) { "" } }
            // keep a literal + (URLDecoder would turn it into a space)
            decode(k) to decode(v)
        }
    val url = params["url"]?.trimEnd('/').orEmpty()
    val token = params["token"].orEmpty()
    val server = runCatching { URI(url) }.getOrNull()
    require(server != null && server.scheme in setOf("https", "http") && !server.host.isNullOrEmpty()) { "Bad server URL" }
    require(token.isNotEmpty()) { "Missing token" }
    ServerConfig(url, token)
}

private fun decode(s: String) = URLDecoder.decode(s.replace("+", "%2B"), "UTF-8")
