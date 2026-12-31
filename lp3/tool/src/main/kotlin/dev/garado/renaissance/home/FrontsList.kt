package dev.garado.renaissance.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.api.Front
import dev.garado.renaissance.ui.NavRow
import dev.garado.renaissance.ui.Note

// home tab, fronts view: one row per front, in server order; tapping one opens its campaigns
@Composable
fun FrontsList(data: Loaded<HomeLists>, onOpen: (Front) -> Unit) {
    when (data) {
        Loaded.Idle -> Note("Not connected")
        Loaded.Loading -> Note("Loading")
        Loaded.Failed -> Note("Couldn't load fronts")
        is Loaded.Ok -> if (data.value.fronts.isEmpty()) {
            Note("No fronts")
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(1f.gridUnitsAsDp())) {
                items(data.value.fronts, key = { it.id }) { front -> NavRow(front.name) { onOpen(front) } }
            }
        }
    }
}
