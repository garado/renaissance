package dev.garado.renaissance.campaign

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.SealedLightActivity
import com.thelightphone.sdk.SimpleLightScreen
import com.thelightphone.sdk.ui.LightBarButton
import com.thelightphone.sdk.ui.LightIcons
import com.thelightphone.sdk.ui.LightTheme
import com.thelightphone.sdk.ui.LightThemeController
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.LightTopBar
import com.thelightphone.sdk.ui.LightTopBarCenter
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.data.AppData
import dev.garado.renaissance.data.Loaded
import dev.garado.renaissance.ui.EmptyNote
import java.time.LocalDate

// a campaign's counters, habits and tasks; opened from the browse tab's campaigns view
class CampaignDetailsScreen(
    sealedActivity: SealedLightActivity,
    private val campaignId: String,
    private val data: AppData,
) : SimpleLightScreen<Unit>(sealedActivity) {

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val loaded by data.lists.collectAsState()
        val lists = (loaded as? Loaded.Ok)?.value
        val campaign = lists?.campaign(campaignId)
        val tasks = remember(lists) { lists?.let { campaignTasks(campaignId, it.tasks) }.orEmpty() }
        val today = remember { LocalDate.now() }

        // nothing at all: one note in the middle of the whole screen, not the space under the header
        val empty = campaign == null || (tasks.isEmpty() && campaign.counters.isEmpty() && campaign.habits.isEmpty())

        LightTheme(colors = themeColors) {
            Box(modifier = Modifier.fillMaxSize().background(LightThemeTokens.colors.background)) {
                Column(modifier = Modifier.fillMaxSize()) {
                    LightTopBar(
                        leftButton = LightBarButton.LightIcon(icon = LightIcons.BACK, onClick = { goBack() }),
                        center = LightTopBarCenter.Text(campaign?.name.orEmpty()),
                        // options go here later
                        rightButton = LightBarButton.LightIcon(icon = LightIcons.ELLIPSES, contentDescription = "Options", sizeUnits = 1.25f, onClick = {}),
                    )

                    Column(modifier = Modifier.weight(1f).padding(horizontal = 1f.gridUnitsAsDp())) {
                        if (campaign != null && !empty) {
                            CampaignBody(campaign, tasks, today) { task ->
                                navigateTo(screenFactory = { CampaignTaskDetailsScreen(it, task.id, data) })
                            }
                        }
                    }
                }
                if (empty) EmptyNote(if (campaign == null) "Campaign not found" else "No tasks")
            }
        }
    }
}
