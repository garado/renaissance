package dev.garado.renaissance.home

import androidx.compose.runtime.Composable
import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.ui.Note

// home tab, campaigns view: every live campaign; tapping one opens it
@Composable
fun CampaignsList(data: Loaded<HomeLists>, onOpen: (Campaign) -> Unit) {
    when (data) {
        Loaded.Idle -> Note("Not connected")
        Loaded.Loading -> Note("Loading")
        Loaded.Failed -> Note("Couldn't load campaigns")
        is Loaded.Ok -> if (data.value.campaigns.isEmpty()) {
            Note("No campaigns")
        } else {
            CampaignRows(data.value.campaigns, data.value.tasks, onOpen)
        }
    }
}
