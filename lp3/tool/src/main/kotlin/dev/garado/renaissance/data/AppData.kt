package dev.garado.renaissance.data

import dev.garado.renaissance.api.Api
import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.Front
import dev.garado.renaissance.api.ServerConfig
import dev.garado.renaissance.api.Task
import dev.garado.renaissance.api.TaskPatch
import dev.garado.renaissance.api.CalendarEvent
import dev.garado.renaissance.api.CalendarEventCreate
import dev.garado.renaissance.api.Habit
import dev.garado.renaissance.api.CalendarEventPatch
import dev.garado.renaissance.api.RunningTimer
import dev.garado.renaissance.api.WorkLog
import dev.garado.renaissance.api.WorkLogCreate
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

class AppData(private val api: Api, private val scope: CoroutineScope) {
    private val _lists = MutableStateFlow<Loaded<AppLists>>(Loaded.Idle)
    val lists: StateFlow<Loaded<AppLists>> = _lists.asStateFlow()

    private val _running = MutableStateFlow<RunningTimer?>(null)
    val running: StateFlow<RunningTimer?> = _running.asStateFlow()

    private val _events = MutableStateFlow<List<CalendarEvent>>(emptyList())
    val events: StateFlow<List<CalendarEvent>> = _events.asStateFlow()

    private val _todayLogs = MutableStateFlow<List<WorkLog>>(emptyList())
    val todayLogs: StateFlow<List<WorkLog>> = _todayLogs.asStateFlow()

    // bumped when a log is added, so the recent logs screen refetches
    private val _logsVersion = MutableStateFlow(0)
    val logsVersion: StateFlow<Int> = _logsVersion.asStateFlow()

    // bumped on every event edit, so screens holding their own event lists refetch
    private val _eventsVersion = MutableStateFlow(0)
    val eventsVersion: StateFlow<Int> = _eventsVersion.asStateFlow()

    private val loggedHere = mutableMapOf<String, WorkLog>()

    private var config: ServerConfig? = null
    private var job: Job? = null

    fun load(config: ServerConfig) {
        this.config = config
        _lists.value = Loaded.Loading
        fetch(config)
    }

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
                    val today = LocalDate.now().toString()
                    // a missing calendar mustn't fail the rest
                    val events = async { orEmpty { api.calendarEvents(config, today, today) } }
                    val logs = async { orEmpty { api.workLogs(config, today).filter { it.workedOn == today } } }
                    val lists = appLists(fronts.await(), campaigns.await(), tasks.await())
                    _running.value = timer.await()
                    _events.value = events.await()
                    _todayLogs.value = logs.await()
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

    private suspend fun <T> orEmpty(load: suspend () -> List<T>): List<T> = try {
        load()
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        emptyList()
    }

    fun clear() {
        job?.cancel()
        config = null
        _lists.value = Loaded.Idle
        _running.value = null
        _events.value = emptyList()
        _todayLogs.value = emptyList()
        loggedHere.clear()
    }

    suspend fun toggleWorkLog(taskId: String) {
        if (_running.value?.log?.taskId == taskId) {
            stopWorkLog()
            return
        }
        val config = config ?: error("not connected")
        _running.value = api.startTimer(config, taskId)
        refresh()
    }

    suspend fun stopWorkLog() {
        val config = config ?: error("not connected")
        api.stopTimer(config)
        _running.value = null
        refresh()
    }

    // shows the tick at once, then refreshes (a ticked habit can wake a dormant campaign)
    suspend fun toggleHabitToday(habit: Habit, today: LocalDate) {
        val config = config ?: error("not connected")
        val day = today.toString()
        val updated = api.setHabitCheck(config, habit.id, day, checked = day !in habit.checks)
        _lists.update { loaded ->
            if (loaded is Loaded.Ok) {
                val campaigns = loaded.value.campaigns.map { c ->
                    if (c.habits.none { it.id == updated.id }) c else c.copy(habits = c.habits.map { if (it.id == updated.id) updated else it })
                }
                Loaded.Ok(loaded.value.copy(campaigns = campaigns))
            } else {
                loaded
            }
        }
        refresh()
    }

    suspend fun createEvent(event: CalendarEventCreate): CalendarEvent {
        val config = config ?: error("not connected")
        val created = api.createCalendarEvent(config, event)
        _eventsVersion.update { it + 1 }
        refresh()
        return created
    }

    suspend fun saveEvent(id: String, patch: CalendarEventPatch): CalendarEvent {
        val config = config ?: error("not connected")
        val saved = api.updateCalendarEvent(config, id, patch)
        _eventsVersion.update { it + 1 }
        refresh()
        return saved
    }

    suspend fun deleteEvent(event: CalendarEvent) {
        val config = config ?: error("not connected")
        api.deleteCalendarEvent(config, event)
        _eventsVersion.update { it + 1 }
        refresh()
    }

    // empty when there's no calendar
    suspend fun eventsBetween(from: LocalDate, to: LocalDate): List<CalendarEvent> {
        val config = config ?: return emptyList()
        return orEmpty { api.calendarEvents(config, from.toString(), to.toString()) }
    }

    // timed, by hand and journal entries from the last [days] days; newest day first, timed by start within a day
    suspend fun recentLogs(today: LocalDate, days: Long = 30): List<WorkLog> {
        val config = config ?: error("not connected")
        return api.workLogs(config, today.minusDays(days).toString())
            .sortedWith(compareByDescending<WorkLog> { it.workedOn }.thenByDescending { it.startedAt.orEmpty() })
    }

    suspend fun addLog(log: WorkLogCreate): WorkLog {
        val config = config ?: error("not connected")
        val created = api.createWorkLog(config, log)
        _logsVersion.update { it + 1 }
        // logs feed time counters and "worked on today"
        refresh()
        return created
    }

    suspend fun setTaskStatus(task: Task, status: String) =
        patchTask(task) { TaskPatch(it.version, status = status) }

    suspend fun toggleSubtask(task: Task, index: Int) {
        val done = !(task.checklist.getOrNull(index)?.done ?: return)
        patchTask(task) { t ->
            TaskPatch(t.version, checklist = t.checklist.mapIndexed { i, item -> if (i == index) item.copy(done = done) else item })
        }
    }

    private suspend fun patchTask(task: Task, change: (Task) -> TaskPatch) {
        val config = config ?: error("not connected")
        val updated = api.patchTask(config, task, change)
        _lists.update { loaded ->
            if (loaded is Loaded.Ok) {
                Loaded.Ok(loaded.value.copy(tasks = loaded.value.tasks.map { if (it.id == updated.id) updated else it }))
            } else {
                loaded
            }
        }
        refresh()
    }

    // only undoes logs made here, as on the web
    suspend fun toggleWorkedToday(task: Task, campaignId: String, today: LocalDate) {
        val config = config ?: error("not connected")
        val mine = loggedHere[task.id]
        if (mine != null) {
            api.deleteWorkLog(config, mine)
            loggedHere.remove(task.id)
            _todayLogs.update { logs -> logs.filter { it.id != mine.id } }
        } else if (_todayLogs.value.none { it.taskId == task.id }) {
            val log = api.logWork(config, campaignId, task.id, today.toString())
            loggedHere[task.id] = log
            _todayLogs.update { it + log }
        }
        refresh()
    }
}
