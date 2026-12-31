package dev.garado.renaissance.tabs

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import dev.garado.renaissance.HomeScreen
import dev.garado.renaissance.home.FrontsList
import dev.garado.renaissance.home.HomeView

@Composable
fun HomeTab(screen: HomeScreen) {
    val view by screen.homeSettings.view.collectAsState(initial = null)
    val fronts by screen.viewModel.home.fronts.collectAsState()

    when (view) {
        HomeView.FRONTS -> FrontsList(fronts)
        HomeView.CAMPAIGNS, null -> {} // not built yet
    }
}
