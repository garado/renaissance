package dev.garado.renaissance.habits

import dev.garado.renaissance.ui.TightLineHeight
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
import dev.garado.renaissance.R
import dev.garado.renaissance.campaign.CampaignDetailsScreen
import dev.garado.renaissance.data.AppData
import dev.garado.renaissance.data.Loaded
import dev.garado.renaissance.today.TodayRow
import dev.garado.renaissance.ui.EmptyNote
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.time.LocalDate

// the mark ticks today; the rest opens the campaign
class HabitsScreen(
    sealedActivity: SealedLightActivity,
    private val data: AppData,
) : SimpleLightScreen<Unit>(sealedActivity) {

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val loaded by data.lists.collectAsState()
        val today = remember { LocalDate.now() }
        val lists = (loaded as? Loaded.Ok)?.value
        val items = remember(lists) { lists?.let { habitItems(it.campaigns, today) }.orEmpty() }
        val scope = rememberCoroutineScope()
        var busy by remember { mutableStateOf(false) }
        var error by remember { mutableStateOf<String?>(null) }
        val row = 1f.gridUnitsAsDp()

        fun tick(item: HabitItem) {
            if (busy) return
            busy = true
            error = null
            scope.launch {
                try {
                    data.toggleHabitToday(item.habit, today)
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    error = "Couldn't save: ${e.message}"
                } finally {
                    busy = false
                }
            }
        }

        LightTheme(colors = themeColors) {
            Box(modifier = Modifier.fillMaxSize().background(LightThemeTokens.colors.background)) {
                Column(modifier = Modifier.fillMaxSize()) {
                    LightTopBar(
                        leftButton = LightBarButton.LightIcon(icon = LightIcons.BACK, contentDescription = "Back", onClick = { goBack() }),
                        center = LightTopBarCenter.Text("Habits"),
                    )
                    LazyColumn(modifier = Modifier.weight(1f).padding(horizontal = 1f.gridUnitsAsDp())) {
                        error?.let { e -> item(key = "error") { LightText(text = e, variant = LightTextVariant.Detail, lighten = true, lineHeight = TightLineHeight) } }
                        itemsIndexed(items, key = { _, it -> it.habit.id }) { i, item ->
                            Box(Modifier.padding(top = if (i == 0) 0f.gridUnitsAsDp() else row)) {
                                TodayRow(
                                    mark = if (item.tickedToday) R.drawable.ic_task_done else R.drawable.ic_task_todo,
                                    title = item.habit.name,
                                    parts = listOf(item.campaign.name, "${item.checks}/${item.target} this week"),
                                    done = item.state == HabitState.DONE,
                                    onMark = { tick(item) },
                                    onClick = { navigateTo(screenFactory = { CampaignDetailsScreen(it, item.campaign.id, data) }) },
                                )
                            }
                        }
                    }
                }
                if (lists != null && items.isEmpty()) EmptyNote("No habits")
            }
        }
    }
}
