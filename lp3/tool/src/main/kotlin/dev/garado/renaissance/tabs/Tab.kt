package dev.garado.renaissance.tabs

import androidx.compose.runtime.Composable
import com.thelightphone.sdk.ui.LightIconConfiguration
import com.thelightphone.sdk.ui.LightIcons

enum class Tab(
    val label: String,
    val icon: LightIconConfiguration,
    val content: @Composable () -> Unit,
) {
    HOME("home", LightIcons.LIST, { HomeTab() }),
    CAMPAIGNS("campaigns", LightIcons.LARGE_LIST, { CampaignsTab() }),
    SCHEDULE("schedule", LightIcons.ALARM, { ScheduleTab() }),
    SETTINGS("settings", LightIcons.SETTINGS, { SettingsTab() }),
}
