package dev.garado.renaissance.browse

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
import dev.garado.renaissance.campaign.CampaignDetailsScreen
import dev.garado.renaissance.data.AppData
import dev.garado.renaissance.data.Loaded
import dev.garado.renaissance.ui.EmptyNote

class FrontCampaignsScreen(
    sealedActivity: SealedLightActivity,
    private val frontId: String,
    private val data: AppData,
    private val settings: BrowseSettingsStore,
) : SimpleLightScreen<Unit>(sealedActivity) {

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val loaded by data.lists.collectAsState()
        val sort by settings.campaignSort.collectAsState(initial = CampaignSort.FRONT)
        val dormant by settings.dormant.collectAsState(initial = DormantShown.SHOW)
        val lists = (loaded as? Loaded.Ok)?.value
        val front = lists?.fronts?.firstOrNull { it.id == frontId }
        val campaigns = remember(lists, sort, dormant) {
            lists?.let { sortCampaigns(it.campaigns.filter { c -> c.frontId == frontId }, it.tasks, sort, dormant) }.orEmpty()
        }

        LightTheme(colors = themeColors) {
            Box(modifier = Modifier.fillMaxSize().background(LightThemeTokens.colors.background)) {
                Column(modifier = Modifier.fillMaxSize()) {
                    LightTopBar(
                        leftButton = LightBarButton.LightIcon(icon = LightIcons.BACK, onClick = { goBack() }),
                        center = LightTopBarCenter.Text(front?.name.orEmpty()),
                    )
                    if (lists != null && campaigns.isNotEmpty()) {
                        Column(modifier = Modifier.weight(1f).padding(horizontal = 1f.gridUnitsAsDp())) {
                            CampaignRows(campaigns, lists.tasks) { c ->
                                navigateTo(screenFactory = { CampaignDetailsScreen(it, c.id, data) })
                            }
                        }
                    }
                }
                when {
                    front == null -> EmptyNote("Front not found")
                    campaigns.isEmpty() -> EmptyNote("No campaigns")
                }
            }
        }
    }
}
