package dev.garado.renaissance.browse

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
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
import dev.garado.renaissance.ui.ChoiceRow
import kotlinx.coroutines.launch

// every choice saves and goes straight back to the list
class BrowseSettingsScreen(
    sealedActivity: SealedLightActivity,
    private val store: BrowseSettingsStore,
) : SimpleLightScreen<Unit>(sealedActivity) {

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val view by store.view.collectAsState(initial = null)
        val campaignSort by store.campaignSort.collectAsState(initial = null)
        val frontSort by store.frontSort.collectAsState(initial = null)
        val dormant by store.dormant.collectAsState(initial = null)
        val scope = rememberCoroutineScope()

        fun choose(save: suspend () -> Unit) {
            scope.launch {
                save()
                goBack()
            }
        }

        LightTheme(colors = themeColors) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(LightThemeTokens.colors.background),
            ) {
                LightTopBar(
                    leftButton = LightBarButton.LightIcon(icon = LightIcons.BACK, onClick = { goBack() }),
                    center = LightTopBarCenter.Text("Browse"),
                )

                Column(
                    verticalArrangement = Arrangement.spacedBy(1.5f.gridUnitsAsDp()),
                    modifier = Modifier.padding(horizontal = 1f.gridUnitsAsDp()),
                ) {
                    ChoiceRow("View", BrowseView.entries, view, { it.label }, { choose { store.setView(it) } })
                    when (view) {
                        BrowseView.CAMPAIGNS -> {
                            ChoiceRow("Sort", CampaignSort.entries, campaignSort, { it.label }, { choose { store.setCampaignSort(it) } })
                            ChoiceRow("Dormant", DormantShown.entries, dormant, { it.label }, { choose { store.setDormant(it) } })
                        }
                        BrowseView.FRONTS -> {
                            ChoiceRow("Sort", FrontSort.entries, frontSort, { it.label }, { choose { store.setFrontSort(it) } })
                        }
                        null -> {}
                    }
                }
            }
        }
    }
}
