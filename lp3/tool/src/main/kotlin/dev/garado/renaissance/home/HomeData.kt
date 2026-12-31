package dev.garado.renaissance.home

import dev.garado.renaissance.api.Api
import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.Front
import dev.garado.renaissance.api.ServerConfig
import dev.garado.renaissance.api.Task
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

sealed interface Loaded<out T> {
    data object Idle : Loaded<Nothing>
    data object Loading : Loaded<Nothing>
    data class Ok<T>(val value: T) : Loaded<T>
    data object Failed : Loaded<Nothing>
}

// campaigns: live ones only, in front order then board order
data class HomeLists(val fronts: List<Front>, val campaigns: List<Campaign>, val tasks: List<Task>)

fun homeLists(fronts: List<Front>, campaigns: List<Campaign>, tasks: List<Task>): HomeLists {
    val frontOrder = fronts.withIndex().associate { (i, f) -> f.id to i }
    val live = campaigns.filter { it.live }
        .sortedWith(compareBy({ frontOrder[it.frontId] ?: Int.MAX_VALUE }, { it.position }))
    return HomeLists(fronts, live, tasks)
}

// what the home tab shows, loaded from the server
class HomeData(private val api: Api, private val scope: CoroutineScope) {
    private val _lists = MutableStateFlow<Loaded<HomeLists>>(Loaded.Idle)
    val lists: StateFlow<Loaded<HomeLists>> = _lists.asStateFlow()

    private var job: Job? = null

    fun load(config: ServerConfig) {
        job?.cancel()
        _lists.value = Loaded.Loading
        job = scope.launch {
            _lists.value = try {
                coroutineScope {
                    val fronts = async { api.fronts(config) }
                    val campaigns = async { api.campaigns(config) }
                    val tasks = async { api.tasks(config) }
                    Loaded.Ok(homeLists(fronts.await(), campaigns.await(), tasks.await()))
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Loaded.Failed
            }
        }
    }

    fun clear() {
        job?.cancel()
        _lists.value = Loaded.Idle
    }
}
