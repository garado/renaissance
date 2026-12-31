package dev.garado.renaissance.campaign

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
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.SealedLightActivity
import com.thelightphone.sdk.SimpleLightScreen
import com.thelightphone.sdk.ui.LightBarButton
import com.thelightphone.sdk.ui.LightBottomBar
import com.thelightphone.sdk.ui.LightIcons
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.LightTheme
import com.thelightphone.sdk.ui.LightThemeController
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.LightTopBar
import com.thelightphone.sdk.ui.LightTopBarCenter
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.data.AppData
import dev.garado.renaissance.data.Loaded
import dev.garado.renaissance.ui.EmptyNote
import dev.garado.renaissance.ui.InfoField
import dev.garado.renaissance.ui.SectionLabel
import java.time.LocalDate

// one task: fields, notes, subtasks. opened from a campaign's task list. status opens its own screen.
class CampaignTaskDetailsScreen(
    sealedActivity: SealedLightActivity,
    private val taskId: String,
    private val data: AppData,
) : SimpleLightScreen<Unit>(sealedActivity) {

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val loaded by data.lists.collectAsState()
        val task = (loaded as? Loaded.Ok)?.value?.task(taskId)
        val running by data.running.collectAsState()
        val scope = rememberCoroutineScope()
        var busy by remember { mutableStateOf(false) }
        val today = remember { LocalDate.now() }
        val row = 1f.gridUnitsAsDp()
        val underLabel = 0.25f.gridUnitsAsDp()

        LightTheme(colors = themeColors) {
            Box(modifier = Modifier.fillMaxSize().background(LightThemeTokens.colors.background)) {
                Column(modifier = Modifier.fillMaxSize()) {
                    LightTopBar(
                        leftButton = LightBarButton.LightIcon(icon = LightIcons.BACK, onClick = { goBack() }),
                        center = LightTopBarCenter.Text(task?.title.orEmpty()),
                        // options go here later
                        rightButton = LightBarButton.LightIcon(icon = LightIcons.ELLIPSES, contentDescription = "Options", sizeUnits = 1.25f, onClick = {}),
                    )

                    if (task != null) {
                        val fields = taskFields(task, today)
                        val notes = task.notes?.trim().orEmpty()
                        LazyColumn(modifier = Modifier.weight(1f).padding(horizontal = 1f.gridUnitsAsDp())) {
                            itemsIndexed(fields, key = { _, f -> "field-${f.label}" }) { i, f ->
                                InfoField(
                                    f.label,
                                    f.value,
                                    Modifier.padding(top = if (i == 0) 0f.gridUnitsAsDp() else row),
                                    onClick = if (f.label == "Status") {
                                        { navigateTo(screenFactory = { CampaignTaskStatusScreen(it, taskId, data) }) }
                                    } else {
                                        null
                                    },
                                )
                            }
                            if (notes.isNotEmpty()) {
                                item(key = "notes") {
                                    Column(modifier = Modifier.padding(top = row)) {
                                        SectionLabel("Notes")
                                        LightText(text = notes, variant = LightTextVariant.Copy, modifier = Modifier.padding(top = underLabel))
                                    }
                                }
                            }
                            if (task.checklist.isNotEmpty()) {
                                item(key = "subtasks") { Box(Modifier.padding(top = row)) { SectionLabel("Subtasks") } }
                                itemsIndexed(task.checklist, key = { i, _ -> "subtask-$i" }) { i, item ->
                                    Box(Modifier.padding(top = if (i == 0) underLabel else row)) { SubtaskRow(item) }
                                }
                            }
                        }

                        val logging = running?.log?.taskId == task.id
                        LightBottomBar(
                            items = listOf(
                                LightBarButton.Text(
                                    text = if (logging) "STOP WORK LOG" else "START WORK LOG",
                                    enabled = !busy,
                                    onClick = {
                                        busy = true
                                        scope.launch {
                                            try {
                                                data.toggleWorkLog(task.id)
                                            } catch (e: CancellationException) {
                                                throw e
                                            } catch (e: Exception) {
                                                // the label stays as it was; nothing else to show yet
                                            } finally {
                                                busy = false
                                            }
                                        }
                                    },
                                ),
                            ),
                        )
                    }
                }
                if (task == null) EmptyNote("Task not found")
            }
        }
    }
}
