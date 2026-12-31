package dev.garado.renaissance.browse

import androidx.compose.runtime.Composable
import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.data.AppLists
import dev.garado.renaissance.data.Loaded
import dev.garado.renaissance.ui.Note

// browse tab, campaigns view: every live campaign; tapping one opens it
@Composable
fun CampaignsList(data: Loaded<AppLists>, onOpen: (Campaign) -> Unit) {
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
