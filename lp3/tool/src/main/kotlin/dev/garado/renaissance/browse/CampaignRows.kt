package dev.garado.renaissance.browse

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.Task
import java.time.LocalDate

// a scrolling list of campaign rows; used by the campaigns view and a front's screen
@Composable
fun CampaignRows(campaigns: List<Campaign>, tasks: List<Task>, onOpen: (Campaign) -> Unit) {
    val today = remember { LocalDate.now() }
    LazyColumn(verticalArrangement = Arrangement.spacedBy(1f.gridUnitsAsDp())) {
        items(campaigns, key = { it.id }) { c ->
            CampaignRow(c, campaignMeta(c, tasks, today)) { onOpen(c) }
        }
    }
}
