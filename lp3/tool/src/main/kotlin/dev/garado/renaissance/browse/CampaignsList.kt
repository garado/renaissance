package dev.garado.renaissance.browse

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.data.AppLists
import dev.garado.renaissance.data.Loaded
import dev.garado.renaissance.ui.Note

@Composable
fun CampaignsList(data: Loaded<AppLists>, sort: CampaignSort, dormant: DormantShown, onOpen: (Campaign) -> Unit) {
    when (data) {
        Loaded.Idle -> Note("Not connected")
        Loaded.Loading -> Note("Loading")
        Loaded.Failed -> Note("Couldn't load campaigns")
        is Loaded.Ok -> {
            val lists = data.value
            val campaigns = remember(lists, sort, dormant) { sortCampaigns(lists.campaigns, lists.tasks, sort, dormant) }
            if (campaigns.isEmpty()) Note("No campaigns") else CampaignRows(campaigns, lists.tasks, onOpen)
        }
    }
}
