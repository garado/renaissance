package dev.garado.renaissance.tabs

import androidx.annotation.DrawableRes
import androidx.compose.runtime.Composable
import com.thelightphone.sdk.ui.LightIconConfiguration
import com.thelightphone.sdk.ui.LightIcons
import dev.garado.renaissance.HomeScreen
import dev.garado.renaissance.R

// size in grid units; the sdk's bar default is 2
sealed interface TabIcon {
    val size: Float

    data class Sdk(val icon: LightIconConfiguration, override val size: Float = 2f) : TabIcon
    data class Drawable(@DrawableRes val id: Int, override val size: Float = 2f) : TabIcon
}

enum class Tab(
    val label: String,
    val icon: TabIcon,
    val content: @Composable (HomeScreen) -> Unit,
    val menu: ((HomeScreen) -> Unit)? = null,
    val menuIcon: LightIconConfiguration = LightIcons.ELLIPSES,
    // when set, the bottom bar icon opens this screen instead of switching tabs
    val opens: ((HomeScreen) -> Unit)? = null,
    // runs after switching to this tab
    val onSelect: ((HomeScreen) -> Unit)? = null,
    // replaces the shell's title bar
    val topBar: (@Composable (HomeScreen) -> Unit)? = null,
) {
    HOME("Home", TabIcon.Drawable(R.drawable.ic_home), { HomeTab(it) }, menu = { it.openSettings() }, menuIcon = LightIcons.SETTINGS),
    BROWSE("Browse", TabIcon.Sdk(LightIcons.LIST), { BrowseTab(it) }, menu = { it.openBrowseSettings() }),
    CAMPAIGNS("Campaigns", TabIcon.Sdk(LightIcons.LARGE_LIST), { CampaignsTab() }),
    SCHEDULE("Schedule", TabIcon.Drawable(R.drawable.ic_calendar), {}, opens = { it.openSchedule() }),
    SEARCH("Search", TabIcon.Sdk(LightIcons.SEARCH, size = 1.5f), { SearchTab(it) }, onSelect = { it.editSearch() }, topBar = { SearchHeader(it) }),
}
