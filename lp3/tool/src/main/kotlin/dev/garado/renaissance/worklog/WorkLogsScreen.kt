package dev.garado.renaissance.worklog

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.SealedLightActivity
import com.thelightphone.sdk.SimpleLightScreen
import com.thelightphone.sdk.ui.LightBarButton
import com.thelightphone.sdk.ui.LightIcons
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.LightTheme
import com.thelightphone.sdk.ui.LightThemeController
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.LightTopBar
import com.thelightphone.sdk.ui.LightTopBarCenter
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.api.WorkLog
import dev.garado.renaissance.data.AppData
import dev.garado.renaissance.data.Loaded
import dev.garado.renaissance.ui.EmptyNote
import dev.garado.renaissance.ui.ItemRow
import kotlinx.coroutines.CancellationException
import java.time.LocalDate

class WorkLogsScreen(
    sealedActivity: SealedLightActivity,
    private val data: AppData,
) : SimpleLightScreen<Unit>(sealedActivity) {

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val loaded by data.lists.collectAsState()
        val running by data.running.collectAsState()
        val logsVersion by data.logsVersion.collectAsState()
        val campaigns = (loaded as? Loaded.Ok)?.value?.campaigns.orEmpty()
        val today = remember { LocalDate.now() }
        var logs by remember { mutableStateOf<Loaded<List<WorkLog>>>(Loaded.Loading) }

        LaunchedEffect(running?.log?.id, logsVersion) {
            logs = try {
                Loaded.Ok(data.recentLogs(today))
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Loaded.Failed
            }
        }

        LightTheme(colors = themeColors) {
            Box(modifier = Modifier.fillMaxSize().background(LightThemeTokens.colors.background)) {
                Column(modifier = Modifier.fillMaxSize()) {
                    LightTopBar(
                        leftButton = LightBarButton.LightIcon(icon = LightIcons.BACK, onClick = { goBack() }),
                        center = LightTopBarCenter.Text("Recent logs"),
                        rightButton = LightBarButton.LightIcon(icon = LightIcons.ADD, contentDescription = "New log", sizeUnits = 1.25f, onClick = {
                            navigateTo(screenFactory = { NewLogScreen(it, data) })
                        }),
                    )
                    val list = (logs as? Loaded.Ok)?.value
                    if (!list.isNullOrEmpty()) {
                        LazyColumn(
                            verticalArrangement = Arrangement.spacedBy(1f.gridUnitsAsDp()),
                            modifier = Modifier.weight(1f).padding(horizontal = 1f.gridUnitsAsDp()),
                        ) {
                            items(list, key = { it.id }) { log ->
                                if (log.journal) {
                                    // a note's first line: smaller, one line
                                    ItemRow(workLogTitle(log, campaigns), workLogParts(log, today), variant = LightTextVariant.Paragraph, maxLines = 1)
                                } else {
                                    ItemRow(workLogTitle(log, campaigns), workLogParts(log, today))
                                }
                            }
                        }
                    }
                }
                when (val l = logs) {
                    Loaded.Loading, Loaded.Idle -> EmptyNote("Loading")
                    Loaded.Failed -> EmptyNote("Couldn't load logs")
                    is Loaded.Ok -> if (l.value.isEmpty()) EmptyNote("No logs")
                }
            }
        }
    }
}
