package dev.garado.renaissance.tabs

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import dev.garado.renaissance.HomeScreen
import dev.garado.renaissance.browse.BrowseView
import dev.garado.renaissance.browse.CampaignSort
import dev.garado.renaissance.browse.CampaignsList
import dev.garado.renaissance.browse.DormantShown
import dev.garado.renaissance.browse.FrontSort
import dev.garado.renaissance.browse.FrontsList

@Composable
fun BrowseTab(screen: HomeScreen) {
    val settings = screen.browseSettings
    val view by settings.view.collectAsState(initial = null)
    val campaignSort by settings.campaignSort.collectAsState(initial = CampaignSort.FRONT)
    val frontSort by settings.frontSort.collectAsState(initial = FrontSort.BOARD)
    val dormant by settings.dormant.collectAsState(initial = DormantShown.SHOW)
    val lists by screen.viewModel.data.lists.collectAsState()

    when (view) {
        BrowseView.CAMPAIGNS -> CampaignsList(lists, campaignSort, dormant, screen::openCampaign)
        BrowseView.FRONTS -> FrontsList(lists, frontSort, screen::openFront)
        null -> {}
    }
}
