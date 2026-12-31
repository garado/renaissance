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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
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

class AppData(private val api: Api, private val scope: CoroutineScope, private val cache: AppCache? = null) {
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

    // cache writes and deletes take turns; a write started before an unpair is dropped
    private val cacheLock = Mutex()
    private var generation = 0

    // the saved copy for this server, if nothing is on screen yet; doesn't touch the network.
    // writes go to that server from here on, so offline they fail with the real network error.
    suspend fun showCached(config: ServerConfig) {
        if (_lists.value is Loaded.Ok) return
        val saved = withContext(Dispatchers.IO) { cache?.read() } ?: return
        if (saved.serverUrl != config.url || _lists.value is Loaded.Ok) return
        this.config = config
        _lists.value = Loaded.Ok(appLists(saved.fronts, saved.campaigns, saved.tasks))
        // a day-old timer, events or logs may be wrong
        if (saved.day == LocalDate.now().toString()) {
            _running.value = saved.running
            _events.value = saved.events
            _todayLogs.value = saved.todayLogs
            loadedDay = saved.day
        }
    }

    // keeps what's on screen (e.g. the saved copy) while it loads, and if loading fails
    fun load(config: ServerConfig) {
        this.config = config
        val showing = _lists.value is Loaded.Ok
        if (!showing) _lists.value = Loaded.Loading
        fetch(config, quiet = showing)
    }

    private fun refresh() {
        val config = config ?: return
        fetch(config, quiet = true)
    }

    // the change seq the shown data is current to; null until a load has worked
    private var seq: Long? = null

    // the day today's events and logs were loaded for
    private var loadedDay: String? = null

    private var polls = 0

    // a cheap "anything new?" against the server; reloads quietly if so. throws if unreachable.
    // calendar events aren't in the change feed, so every other poll re-reads today's too.
    suspend fun poll() {
        val config = config ?: return
        if (job?.isActive == true) return
        val since = seq
        when {
            since == null || loadedDay != LocalDate.now().toString() -> refresh()
            api.changedSince(config, since) -> {
                // screens with their own lists (recent logs, the calendar) refetch too
                _logsVersion.update { it + 1 }
                _eventsVersion.update { it + 1 }
                refresh()
            }
            ++polls % 2 == 0 -> {
                val events = api.calendarEvents(config, loadedDay!!, loadedDay!!)
                if (events != _events.value) {
                    _events.value = events
                    _eventsVersion.update { it + 1 }
                }
            }
        }
    }

    private fun fetch(config: ServerConfig, quiet: Boolean = false) {
        job?.cancel()
        val gen = generation
        job = scope.launch {
            val result = try {
                coroutineScope {
                    // started first, so a change made while loading still shows up on the next poll;
                    // failing only means the next poll reloads
                    val cursor = async { orNull { api.eventCursor(config) } }
                    seq = null
                    val fronts = async { api.fronts(config) }
                    val campaigns = async { api.campaigns(config) }
                    val tasks = async { api.tasks(config) }
                    val timer = async { api.timer(config) }
                    val today = LocalDate.now().toString()
                    // a calendar or log hiccup keeps what we had, if it's for today
                    val sameDay = loadedDay == today
                    val events = async { orNull { api.calendarEvents(config, today, today) } }
                    val logs = async { orNull { api.workLogs(config, today).filter { it.workedOn == today } } }
                    val lists = appLists(fronts.await(), campaigns.await(), tasks.await())
                    _running.value = timer.await()
                    _events.value = events.await() ?: if (sameDay) _events.value else emptyList()
                    _todayLogs.value = logs.await() ?: if (sameDay) _todayLogs.value else emptyList()
                    loadedDay = today
                    val saved = CachedData(config.url, today, lists.fronts, lists.campaigns, lists.tasks, _running.value, _events.value, _todayLogs.value)
                    cacheLock.withLock {
                        if (gen == generation) withContext(Dispatchers.IO) { cache?.write(saved) }
                    }
                    seq = cursor.await()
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

    private suspend fun <T> orNull(load: suspend () -> T): T? = try {
        load()
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        null
    }

    // the server the shown data came from
    val serverUrl: String? get() = config?.url

    // forgets what's on screen; the saved copy goes too only when [forget] (unpairing)
    fun clear(forget: Boolean = false) {
        job?.cancel()
        generation++
        config = null
        seq = null
        loadedDay = null
        _lists.value = Loaded.Idle
        _running.value = null
        _events.value = emptyList()
        _todayLogs.value = emptyList()
        loggedHere.clear()
        if (forget) scope.launch { cacheLock.withLock { withContext(Dispatchers.IO) { cache?.delete() } } }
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
        return orNull { api.calendarEvents(config, from.toString(), to.toString()) }.orEmpty()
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
