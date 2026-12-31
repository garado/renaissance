package dev.garado.renaissance.tabs

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.HomeScreen
import dev.garado.renaissance.data.Loaded
import dev.garado.renaissance.habits.habitItems
import dev.garado.renaissance.habits.habitSummary
import dev.garado.renaissance.today.TodayEventRow
import dev.garado.renaissance.today.eventsOn
import dev.garado.renaissance.today.todayItems
import dev.garado.renaissance.today.todaySummary
import dev.garado.renaissance.ui.InfoField
import dev.garado.renaissance.ui.SectionLabel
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
    val events = remember(allEvents) { eventsOn(allEvents, today, zone) }
    val tasks = remember(lists, logs) {
        lists?.let { todaySummary(todayItems(it, today, logs, zone)) } ?: "-"
    }
    val habits = remember(lists) { lists?.let { habitSummary(habitItems(it.campaigns, today)) } ?: "-" }
    val row = 1f.gridUnitsAsDp()
    val section = 1.5f.gridUnitsAsDp()
    val underLabel = 0.25f.gridUnitsAsDp()

    Column(modifier = Modifier.verticalScroll(rememberScrollState())) {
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

        Box(Modifier.padding(top = section)) { SectionLabel("Events today") }
        if (events.isEmpty()) {
            LightText(text = "None", variant = LightTextVariant.Copy, modifier = Modifier.padding(top = underLabel))
        }
        events.forEachIndexed { i, e ->
            Box(Modifier.padding(top = if (i == 0) underLabel else row)) {
                TodayEventRow(e, today, zone) { screen.openEvent(e) }
            }
        }

        InfoField("Tasks today", tasks, Modifier.padding(top = section), onClick = { screen.openToday() })
        InfoField("Habits", habits, Modifier.padding(top = section), onClick = { screen.openHabits() })
    }
}
