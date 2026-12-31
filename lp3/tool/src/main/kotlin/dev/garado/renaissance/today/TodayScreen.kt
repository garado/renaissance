package dev.garado.renaissance.today

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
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
import com.thelightphone.sdk.SealedLightActivity
import com.thelightphone.sdk.SimpleLightScreen
import com.thelightphone.sdk.ui.LightBarButton
import com.thelightphone.sdk.ui.LightIcons
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.LightTheme
import com.thelightphone.sdk.ui.LightThemeController
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.LightTopBar
import com.thelightphone.sdk.ui.LightTopBarCenter
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.campaign.CampaignDetailsScreen
import dev.garado.renaissance.campaign.CampaignTaskDetailsScreen
import dev.garado.renaissance.data.AppData
import dev.garado.renaissance.data.Loaded
import dev.garado.renaissance.ui.EmptyNote
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.ZoneId

class TodayScreen(
    sealedActivity: SealedLightActivity,
    private val data: AppData,
) : SimpleLightScreen<Unit>(sealedActivity) {

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val loaded by data.lists.collectAsState()
        val allEvents by data.events.collectAsState()
        val logs by data.todayLogs.collectAsState()
        val today = remember { LocalDate.now() }
        val zone = remember { ZoneId.systemDefault() }
        val lists = (loaded as? Loaded.Ok)?.value
        val items = remember(lists, logs) { lists?.let { todayItems(it, today, logs, zone) }.orEmpty() }
        val events = remember(allEvents) { eventsOn(allEvents, today, zone) }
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

        LightTheme(colors = themeColors) {
            Box(modifier = Modifier.fillMaxSize().background(LightThemeTokens.colors.background)) {
                Column(modifier = Modifier.fillMaxSize()) {
                    LightTopBar(
                        leftButton = LightBarButton.LightIcon(icon = LightIcons.BACK, onClick = { goBack() }),
                        center = LightTopBarCenter.Text("Today"),
                    )
                    LazyColumn(modifier = Modifier.weight(1f).padding(horizontal = 1f.gridUnitsAsDp())) {
                        error?.let { e ->
                            item(key = "error") { LightText(text = e, variant = LightTextVariant.Detail, lighten = true) }
                        }
                        itemsIndexed(events, key = { _, e -> "event-${e.id}" }) { i, e ->
                            Box(Modifier.padding(top = if (i == 0) 0f.gridUnitsAsDp() else row)) { TodayEventRow(e, today, zone) }
                        }
                        itemsIndexed(items, key = { _, it -> "item-${it.key}" }) { i, item ->
                            Box(Modifier.padding(top = if (i == 0 && events.isEmpty()) 0f.gridUnitsAsDp() else row)) {
                                TodayItemRow(
                                    item,
                                    onTick = { tick(item) },
                                    onClick = {
                                        val taskId = item.taskId
                                        val campaignId = item.campaignId
                                        when {
                                            taskId != null -> navigateTo(screenFactory = { CampaignTaskDetailsScreen(it, taskId, data) })
                                            campaignId != null -> navigateTo(screenFactory = { CampaignDetailsScreen(it, campaignId, data) })
                                        }
                                    },
                                )
                            }
                        }
                    }
                }
                if (lists != null && items.isEmpty() && events.isEmpty()) EmptyNote("No tasks or events")
            }
        }
    }
}
