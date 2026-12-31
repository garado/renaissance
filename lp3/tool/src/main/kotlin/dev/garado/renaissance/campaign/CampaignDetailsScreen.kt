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
import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.Task
import dev.garado.renaissance.ui.EmptyNote
import java.time.LocalDate

// a campaign's tasks; opened from the home tab's campaigns view
class CampaignDetailsScreen(
    sealedActivity: SealedLightActivity,
    private val campaign: Campaign,
    private val allTasks: List<Task>,
) : SimpleLightScreen<Unit>(sealedActivity) {

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val tasks = remember { campaignTasks(campaign.id, allTasks) }
        val today = remember { LocalDate.now() }

        // nothing at all: one note in the middle of the whole screen, not the space under the header
        val empty = tasks.isEmpty() && campaign.counters.isEmpty() && campaign.habits.isEmpty()

        LightTheme(colors = themeColors) {
            Box(modifier = Modifier.fillMaxSize().background(LightThemeTokens.colors.background)) {
                Column(modifier = Modifier.fillMaxSize()) {
                    LightTopBar(
                        leftButton = LightBarButton.LightIcon(icon = LightIcons.BACK, onClick = { goBack() }),
                        center = LightTopBarCenter.Text(campaign.name),
                        // options go here later
                        rightButton = LightBarButton.LightIcon(icon = LightIcons.ELLIPSES, contentDescription = "Options", sizeUnits = 1.25f, onClick = {}),
                    )

                    Column(modifier = Modifier.weight(1f).padding(horizontal = 1f.gridUnitsAsDp())) {
                        if (!empty) CampaignBody(campaign, tasks, today)
                    }
                }
                if (empty) EmptyNote("No tasks")
            }
        }
    }
}
