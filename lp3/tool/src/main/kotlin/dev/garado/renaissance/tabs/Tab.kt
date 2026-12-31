package dev.garado.renaissance.tabs

import androidx.annotation.DrawableRes
import androidx.compose.runtime.Composable
import com.thelightphone.sdk.ui.LightIconConfiguration
import com.thelightphone.sdk.ui.LightIcons
import dev.garado.renaissance.HomeScreen
import dev.garado.renaissance.R

// a bottom bar icon: one of the sdk's, or one of our drawables when the sdk has none
sealed interface TabIcon {
    data class Sdk(val icon: LightIconConfiguration) : TabIcon
    data class Drawable(@DrawableRes val id: Int) : TabIcon
}

// in bottom bar order
enum class Tab(
    val label: String,
    val icon: TabIcon,
    val content: @Composable (HomeScreen) -> Unit,
    // shown as ... in the top right when set
    val menu: ((HomeScreen) -> Unit)? = null,
) {
    HOME("Home", TabIcon.Drawable(R.drawable.ic_home), { HomeTab(it) }),
    BROWSE("Browse", TabIcon.Sdk(LightIcons.LIST), { BrowseTab(it) }, menu = { it.openBrowseSettings() }),
    CAMPAIGNS("Campaigns", TabIcon.Sdk(LightIcons.LARGE_LIST), { CampaignsTab() }),
    SCHEDULE("Schedule", TabIcon.Sdk(LightIcons.ALARM), { ScheduleTab() }),
    SETTINGS("Settings", TabIcon.Sdk(LightIcons.SETTINGS), { SettingsTab(it) }),
}
