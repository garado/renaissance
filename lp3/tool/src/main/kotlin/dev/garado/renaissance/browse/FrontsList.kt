package dev.garado.renaissance.browse

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.api.Front
import dev.garado.renaissance.data.AppLists
import dev.garado.renaissance.data.Loaded
import dev.garado.renaissance.ui.NavRow
import dev.garado.renaissance.ui.Note

@Composable
fun FrontsList(data: Loaded<AppLists>, sort: FrontSort, onOpen: (Front) -> Unit) {
    when (data) {
        Loaded.Idle -> Note("Not connected")
        Loaded.Loading -> Note("Loading")
        Loaded.Failed -> Note("Couldn't load fronts")
        is Loaded.Ok -> if (data.value.fronts.isEmpty()) {
            Note("No fronts")
        } else {
            val fronts = remember(data.value.fronts, sort) { sortFronts(data.value.fronts, sort) }
            LazyColumn(verticalArrangement = Arrangement.spacedBy(1f.gridUnitsAsDp())) {
                items(fronts, key = { it.id }) { front ->
                    NavRow(frontTitle(front), frontParts(front, data.value.campaigns)) { onOpen(front) }
                }
            }
        }
    }
}
