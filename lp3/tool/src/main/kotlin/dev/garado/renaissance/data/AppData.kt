package dev.garado.renaissance.data

import dev.garado.renaissance.api.Api
import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.Front
import dev.garado.renaissance.api.ServerConfig
import dev.garado.renaissance.api.Task
import dev.garado.renaissance.api.RunningTimer
import dev.garado.renaissance.api.WorkLog
import java.time.LocalDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

sealed interface Loaded<out T> {
    data object Idle : Loaded<Nothing>
    data object Loading : Loaded<Nothing>
    data class Ok<T>(val value: T) : Loaded<T>
    data object Failed : Loaded<Nothing>
}

// campaigns: live ones only, in front order then board order
data class AppLists(val fronts: List<Front>, val campaigns: List<Campaign>, val tasks: List<Task>) {
    fun campaign(id: String) = campaigns.firstOrNull { it.id == id }
    fun task(id: String) = tasks.firstOrNull { it.id == id }
}

fun appLists(fronts: List<Front>, campaigns: List<Campaign>, tasks: List<Task>): AppLists {
    val frontOrder = fronts.withIndex().associate { (i, f) -> f.id to i }
    val live = campaigns.filter { it.live }
        .sortedWith(compareBy({ frontOrder[it.frontId] ?: Int.MAX_VALUE }, { it.position }))
    return AppLists(fronts, live, tasks)
}

// what the app shows, loaded from the server; screens read it and write through it
class AppData(private val api: Api, private val scope: CoroutineScope) {
    private val _lists = MutableStateFlow<Loaded<AppLists>>(Loaded.Idle)
    val lists: StateFlow<Loaded<AppLists>> = _lists.asStateFlow()

    // the running timer, loaded with the lists
    private val _running = MutableStateFlow<RunningTimer?>(null)
    val running: StateFlow<RunningTimer?> = _running.asStateFlow()

    private var config: ServerConfig? = null
    private var job: Job? = null

    fun load(config: ServerConfig) {
        this.config = config
        _lists.value = Loaded.Loading
        fetch(config)
    }

    // reload without showing "Loading"; keeps what's on screen if it fails
    private fun refresh() {
        val config = config ?: return
        fetch(config, quiet = true)
    }

    private fun fetch(config: ServerConfig, quiet: Boolean = false) {
        job?.cancel()
        job = scope.launch {
            val result = try {
                coroutineScope {
                    val fronts = async { api.fronts(config) }
                    val campaigns = async { api.campaigns(config) }
                    val tasks = async { api.tasks(config) }
                    val timer = async { api.timer(config) }
                    val lists = appLists(fronts.await(), campaigns.await(), tasks.await())
                    _running.value = timer.await()
                    Loaded.Ok(lists)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Loaded.Failed
            }
            if (!(quiet && result == Loaded.Failed)) _lists.value = result
        }
    }

    fun clear() {
        job?.cancel()
        config = null
        _lists.value = Loaded.Idle
        _running.value = null
    }

    // starts a work log on this task (stopping any other timer), or stops it if it's this task's. throws on failure.
    suspend fun toggleWorkLog(taskId: String) {
        if (_running.value?.log?.taskId == taskId) {
            stopWorkLog()
            return
        }
        val config = config ?: error("not connected")
        _running.value = api.startTimer(config, taskId)
        refresh()
    }

    // stops whatever timer is running. throws on failure.
    suspend fun stopWorkLog() {
        val config = config ?: error("not connected")
        api.stopTimer(config)
        _running.value = null
        // a stopped log adds minutes to the campaign's time counters
        refresh()
    }

    // timed logs from the last [days] days, newest first. throws on failure.
    suspend fun recentTimedLogs(today: LocalDate, days: Long = 30): List<WorkLog> {
        val config = config ?: error("not connected")
        return api.workLogs(config, today.minusDays(days).toString())
            .filter { it.startedAt != null }
            .sortedByDescending { it.startedAt }
    }

    // shows the change at once, then refreshes: the server may have made a repeat's next copy
    // or changed a campaign's progress and dormancy. throws on failure.
    suspend fun setTaskStatus(task: Task, status: String) {
        val config = config ?: error("not connected")
        val updated = api.setTaskStatus(config, task, status)
        _lists.update { loaded ->
            if (loaded is Loaded.Ok) {
                Loaded.Ok(loaded.value.copy(tasks = loaded.value.tasks.map { if (it.id == updated.id) updated else it }))
            } else {
                loaded
            }
        }
        refresh()
    }
}
