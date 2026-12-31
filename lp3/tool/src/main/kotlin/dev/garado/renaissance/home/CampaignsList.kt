package dev.garado.renaissance.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.Task
import dev.garado.renaissance.ui.Note
import java.time.LocalDate

// home tab, campaigns view: every live campaign; tapping one opens it
@Composable
fun CampaignsList(data: Loaded<HomeLists>, onOpen: (Campaign, List<Task>) -> Unit) {
    when (data) {
        Loaded.Idle -> Note("Not connected")
        Loaded.Loading -> Note("Loading")
        Loaded.Failed -> Note("Couldn't load campaigns")
        is Loaded.Ok -> {
            val lists = data.value
            val today = remember { LocalDate.now() }
            if (lists.campaigns.isEmpty()) {
                Note("No campaigns")
            } else {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(1f.gridUnitsAsDp())) {
                    items(lists.campaigns, key = { it.id }) { c ->
                        CampaignRow(c, campaignMeta(c, lists.tasks, today)) { onOpen(c, lists.tasks) }
                    }
                }
            }
        }
    }
}
