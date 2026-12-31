package dev.garado.renaissance.home

import dev.garado.renaissance.api.Api
import dev.garado.renaissance.api.Front
import dev.garado.renaissance.api.ServerConfig
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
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

// what the home tab shows, loaded from the server
class HomeData(private val api: Api, private val scope: CoroutineScope) {
    private val _fronts = MutableStateFlow<Loaded<List<Front>>>(Loaded.Idle)
    val fronts: StateFlow<Loaded<List<Front>>> = _fronts.asStateFlow()

    private var job: Job? = null

    fun load(config: ServerConfig) {
        job?.cancel()
        _fronts.value = Loaded.Loading
        job = scope.launch {
            _fronts.value = try {
                Loaded.Ok(api.fronts(config))
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Loaded.Failed
            }
        }
    }

    fun clear() {
        job?.cancel()
        _fronts.value = Loaded.Idle
    }
}
