package dev.garado.renaissance.campaign

import dev.garado.renaissance.ui.TightLineHeight
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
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
import com.thelightphone.sdk.ui.lightClickable
import androidx.compose.foundation.layout.Box
import dev.garado.renaissance.data.AppData
import dev.garado.renaissance.ui.Underlined
import dev.garado.renaissance.data.Loaded
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

class CampaignTaskStatusScreen(
    sealedActivity: SealedLightActivity,
    private val taskId: String,
    private val data: AppData,
) : SimpleLightScreen<Unit>(sealedActivity) {

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val loaded by data.lists.collectAsState()
        val task = (loaded as? Loaded.Ok)?.value?.task(taskId)
        val scope = rememberCoroutineScope()
        var saving by remember { mutableStateOf(false) }
        var error by remember { mutableStateOf<String?>(null) }

        LightTheme(colors = themeColors) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(LightThemeTokens.colors.background),
            ) {
                LightTopBar(
                    leftButton = LightBarButton.LightIcon(icon = LightIcons.BACK, onClick = { goBack() }),
                    center = LightTopBarCenter.Text("Status"),
                )

                Column(
                    verticalArrangement = Arrangement.spacedBy(1f.gridUnitsAsDp()),
                    modifier = Modifier.padding(horizontal = 1f.gridUnitsAsDp()),
                ) {
                    TASK_STATUSES.forEach { (value, label) ->
                        Box(
                            modifier = Modifier.fillMaxWidth().lightClickable {
                                if (task == null || saving) return@lightClickable
                                if (task.status == value) {
                                    goBack()
                                    return@lightClickable
                                }
                                saving = true
                                error = null
                                scope.launch {
                                    try {
                                        data.setTaskStatus(task, value)
                                        goBack()
                                    } catch (e: CancellationException) {
                                        throw e
                                    } catch (e: Exception) {
                                        error = "Couldn't save"
                                    } finally {
                                        saving = false
                                    }
                                }
                            },
                        ) {
                            Underlined(label, selected = task?.status == value)
                        }
                    }
                    error?.let { LightText(text = it, variant = LightTextVariant.Detail, lighten = true, lineHeight = TightLineHeight) }
                }
            }
        }
    }
}
