package dev.garado.renaissance.tabs

import androidx.annotation.DrawableRes
import androidx.compose.runtime.Composable
import com.thelightphone.sdk.ui.LightIconConfiguration
import com.thelightphone.sdk.ui.LightIcons
import dev.garado.renaissance.HomeScreen
import dev.garado.renaissance.R

sealed interface TabIcon {
    data class Sdk(val icon: LightIconConfiguration) : TabIcon
    data class Drawable(@DrawableRes val id: Int) : TabIcon
}

enum class Tab(
    val label: String,
    val icon: TabIcon,
    val content: @Composable (HomeScreen) -> Unit,
    val menu: ((HomeScreen) -> Unit)? = null,
    val menuIcon: LightIconConfiguration = LightIcons.ELLIPSES,
    // when set, the bottom bar icon opens this screen instead of switching tabs
    val opens: ((HomeScreen) -> Unit)? = null,
) {
    HOME("Home", TabIcon.Drawable(R.drawable.ic_home), { HomeTab(it) }, menu = { it.openSettings() }, menuIcon = LightIcons.SETTINGS),
    BROWSE("Browse", TabIcon.Sdk(LightIcons.LIST), { BrowseTab(it) }, menu = { it.openBrowseSettings() }),
    CAMPAIGNS("Campaigns", TabIcon.Sdk(LightIcons.LARGE_LIST), { CampaignsTab() }),
    SCHEDULE("Schedule", TabIcon.Drawable(R.drawable.ic_calendar), {}, opens = { it.openSchedule() }),
}
