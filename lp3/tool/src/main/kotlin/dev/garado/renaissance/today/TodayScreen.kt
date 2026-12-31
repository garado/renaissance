package dev.garado.renaissance.today

import androidx.compose.foundation.background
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
import dev.garado.renaissance.campaign.CampaignDetailsScreen
import dev.garado.renaissance.campaign.CampaignTaskDetailsScreen
import dev.garado.renaissance.data.AppData
import dev.garado.renaissance.event.EventDetailsScreen
import java.time.LocalDate

class TodayScreen(
    sealedActivity: SealedLightActivity,
    private val data: AppData,
) : SimpleLightScreen<Unit>(sealedActivity) {

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val today = remember { LocalDate.now() }

        LightTheme(colors = themeColors) {
            Column(modifier = Modifier.fillMaxSize().background(LightThemeTokens.colors.background)) {
                LightTopBar(
                    leftButton = LightBarButton.LightIcon(icon = LightIcons.BACK, onClick = { goBack() }),
                    center = LightTopBarCenter.Text("Tasks today"),
                )
                // events are on the home tab
                DayList(
                    data, today, emptyList(),
                    emptyText = "No tasks",
                    onOpenTask = { id -> navigateTo(screenFactory = { CampaignTaskDetailsScreen(it, id, data) }) },
                    onOpenCampaign = { id -> navigateTo(screenFactory = { CampaignDetailsScreen(it, id, data) }) },
                    onOpenEvent = { e -> navigateTo(screenFactory = { EventDetailsScreen(it, e, data) }) },
                    modifier = Modifier.weight(1f).padding(horizontal = 1f.gridUnitsAsDp()),
                )
            }
        }
    }
}
