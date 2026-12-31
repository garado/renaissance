package dev.garado.renaissance.tabs

import androidx.compose.runtime.Composable
import com.thelightphone.sdk.ui.LightIconConfiguration
import com.thelightphone.sdk.ui.LightIcons
import dev.garado.renaissance.HomeScreen

enum class Tab(
    val label: String,
    val icon: LightIconConfiguration,
    val content: @Composable (HomeScreen) -> Unit,
    // shown as ... in the top right when set
    val menu: ((HomeScreen) -> Unit)? = null,
) {
    BROWSE("Browse", LightIcons.LIST, { BrowseTab(it) }, menu = { it.openBrowseSettings() }),
    CAMPAIGNS("Campaigns", LightIcons.LARGE_LIST, { CampaignsTab() }),
    SCHEDULE("Schedule", LightIcons.ALARM, { ScheduleTab() }),
    SETTINGS("Settings", LightIcons.SETTINGS, { SettingsTab(it) }),
}
