package dev.garado.renaissance.data

import dev.garado.renaissance.api.CalendarEvent
import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.Front
import dev.garado.renaissance.api.RunningTimer
import dev.garado.renaissance.api.Task
import dev.garado.renaissance.api.WorkLog
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File
import java.io.FileOutputStream
import java.nio.file.Files
import java.nio.file.StandardCopyOption

// the last loaded data, shown at once on the next start. events and logs are only for [day].
@Serializable
data class CachedData(
    val serverUrl: String,
    val day: String,
    val fronts: List<Front>,
    val campaigns: List<Campaign>,
    val tasks: List<Task>,
    val running: RunningTimer? = null,
    val events: List<CalendarEvent> = emptyList(),
    val todayLogs: List<WorkLog> = emptyList(),
)

// one json file in the tool's private files dir
class AppCache(private val file: File) {
    private val json = Json { ignoreUnknownKeys = true }

    fun read(): CachedData? = runCatching { json.decodeFromString<CachedData>(file.readText()) }.getOrNull()

    fun write(data: CachedData) {
        runCatching {
            // write, sync, then swap in, so a crash or power loss mid-write doesn't leave half a file
            val tmp = File(file.parentFile, "${file.name}.tmp")
            FileOutputStream(tmp).use { out ->
                out.write(json.encodeToString(CachedData.serializer(), data).toByteArray())
                out.fd.sync()
            }
            Files.move(tmp.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
        }
    }

    fun delete() {
        file.delete()
    }
}
