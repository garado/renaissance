package dev.garado.renaissance.tabs

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.HomeScreen
import dev.garado.renaissance.data.Loaded
import dev.garado.renaissance.today.eventsOn
import dev.garado.renaissance.today.todayItems
import dev.garado.renaissance.today.todaySummary
import dev.garado.renaissance.ui.InfoField
import dev.garado.renaissance.worklog.CurrentWorkLog
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.ZoneId

@Composable
fun HomeTab(screen: HomeScreen) {
    val data = screen.viewModel.data
    val running by data.running.collectAsState()
    val loaded by data.lists.collectAsState()
    val allEvents by data.events.collectAsState()
    val logs by data.todayLogs.collectAsState()
    val scope = rememberCoroutineScope()
    val today = remember { LocalDate.now() }
    val zone = remember { ZoneId.systemDefault() }
    val lists = (loaded as? Loaded.Ok)?.value
    val summary = remember(lists, allEvents, logs) {
        lists?.let { todaySummary(todayItems(it, today, logs, zone), eventsOn(allEvents, today, zone)) } ?: "-"
    }

    Column {
        CurrentWorkLog(
            running = running,
            onOpen = { screen.openWorkLogs() },
            onStop = {
                scope.launch {
                    try {
                        data.stopWorkLog()
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                    }
                }
            },
        )
        InfoField("Today", summary, Modifier.padding(top = 1f.gridUnitsAsDp()), onClick = { screen.openToday() })
    }
}
