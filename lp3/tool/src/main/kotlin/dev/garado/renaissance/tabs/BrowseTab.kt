package dev.garado.renaissance.tabs

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import dev.garado.renaissance.HomeScreen
import dev.garado.renaissance.browse.CampaignsList
import dev.garado.renaissance.browse.FrontsList
import dev.garado.renaissance.browse.BrowseView

@Composable
fun BrowseTab(screen: HomeScreen) {
    val view by screen.browseSettings.view.collectAsState(initial = null)
    val lists by screen.viewModel.data.lists.collectAsState()

    when (view) {
        BrowseView.CAMPAIGNS -> CampaignsList(lists, screen::openCampaign)
        BrowseView.FRONTS -> FrontsList(lists, screen::openFront)
        null -> {}
    }
}
