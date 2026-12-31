package dev.garado.renaissance.today

import dev.garado.renaissance.ui.TightLineHeight
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.api.CalendarEvent
import dev.garado.renaissance.data.AppData
import dev.garado.renaissance.data.Loaded
import dev.garado.renaissance.ui.EmptyNote
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.ZoneId

// a day's events then items. marks tick on today only.
@Composable
fun DayList(
    data: AppData,
    day: LocalDate,
    dayEvents: List<CalendarEvent>,
    onOpenTask: (String) -> Unit,
    onOpenCampaign: (String) -> Unit,
    onOpenEvent: (CalendarEvent) -> Unit,
    modifier: Modifier = Modifier,
    emptyText: String = "No tasks or events",
) {
    val loaded by data.lists.collectAsState()
    val logs by data.todayLogs.collectAsState()
    val today = remember { LocalDate.now() }
    val zone = remember { ZoneId.systemDefault() }
    val isToday = day == today
    val lists = (loaded as? Loaded.Ok)?.value
    val items = remember(lists, logs, day) {
        lists?.let { todayItems(it, day, if (isToday) logs else emptyList(), zone, overdue = isToday) }.orEmpty()
    }
    val events = remember(dayEvents, day) { eventsOn(dayEvents, day, zone) }
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val row = 1f.gridUnitsAsDp()

    fun tick(item: TodayItem) {
        val task = item.taskId?.let { lists?.task(it) } ?: return
        if (busy) return
        busy = true
        error = null
        scope.launch {
            try {
                when (item.tick) {
                    Tick.STATUS -> data.setTaskStatus(task, if (task.status == "done") "todo" else "done")
                    Tick.WORKED -> data.toggleWorkedToday(task, item.campaignId ?: return@launch, today)
                    Tick.SUBTASK -> data.toggleSubtask(task, item.subtaskIndex ?: return@launch)
                    Tick.NONE -> {}
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = "Couldn't save"
            } finally {
                busy = false
            }
        }
    }

    if (lists != null && items.isEmpty() && events.isEmpty()) {
        EmptyNote(emptyText)
        return
    }
    LazyColumn(modifier = modifier) {
        error?.let { e ->
            item(key = "error") { LightText(text = e, variant = LightTextVariant.Detail, lighten = true, lineHeight = TightLineHeight) }
        }
        itemsIndexed(events, key = { _, e -> "event-${e.id}" }) { i, e ->
            Box(Modifier.padding(top = if (i == 0) 0f.gridUnitsAsDp() else row)) { TodayEventRow(e, day, zone) { onOpenEvent(e) } }
        }
        itemsIndexed(items, key = { _, it -> "item-${it.key}" }) { i, item ->
            Box(Modifier.padding(top = if (i == 0 && events.isEmpty()) 0f.gridUnitsAsDp() else row)) {
                TodayItemRow(
                    item,
                    onTick = if (isToday) ({ tick(item) }) else null,
                    onClick = {
                        val taskId = item.taskId
                        val campaignId = item.campaignId
                        when {
                            taskId != null -> onOpenTask(taskId)
                            campaignId != null -> onOpenCampaign(campaignId)
                        }
                    },
                )
            }
        }
    }
}
