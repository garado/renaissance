package dev.garado.renaissance.home

import dev.garado.renaissance.api.Api
import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.Front
import dev.garado.renaissance.api.ServerConfig
import dev.garado.renaissance.api.Task
import dev.garado.renaissance.api.WorkLog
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
data class HomeLists(val fronts: List<Front>, val campaigns: List<Campaign>, val tasks: List<Task>) {
    fun campaign(id: String) = campaigns.firstOrNull { it.id == id }
    fun task(id: String) = tasks.firstOrNull { it.id == id }
}

fun homeLists(fronts: List<Front>, campaigns: List<Campaign>, tasks: List<Task>): HomeLists {
    val frontOrder = fronts.withIndex().associate { (i, f) -> f.id to i }
    val live = campaigns.filter { it.live }
        .sortedWith(compareBy({ frontOrder[it.frontId] ?: Int.MAX_VALUE }, { it.position }))
    return HomeLists(fronts, live, tasks)
}

// what the app shows, loaded from the server; screens read it and write through it
class HomeData(private val api: Api, private val scope: CoroutineScope) {
    private val _lists = MutableStateFlow<Loaded<HomeLists>>(Loaded.Idle)
    val lists: StateFlow<Loaded<HomeLists>> = _lists.asStateFlow()

    // the running timer's log, loaded with the lists
    private val _running = MutableStateFlow<WorkLog?>(null)
    val running: StateFlow<WorkLog?> = _running.asStateFlow()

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
                    val lists = homeLists(fronts.await(), campaigns.await(), tasks.await())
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
        val config = config ?: error("not connected")
        if (_running.value?.taskId == taskId) {
            api.stopTimer(config)
            _running.value = null
        } else {
            _running.value = api.startTimer(config, taskId)
        }
        // a stopped log adds minutes to the campaign's time counters
        refresh()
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
