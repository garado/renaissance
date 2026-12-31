package dev.garado.renaissance.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.api.Front
import dev.garado.renaissance.ui.NavRow

// home tab, fronts view: one row per front, in server order
@Composable
fun FrontsList(fronts: Loaded<List<Front>>) {
    when (fronts) {
        Loaded.Idle -> Note("Not connected")
        Loaded.Loading -> Note("Loading")
        Loaded.Failed -> Note("Couldn't load fronts")
        is Loaded.Ok -> if (fronts.value.isEmpty()) {
            Note("No fronts")
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(1f.gridUnitsAsDp())) {
                items(fronts.value, key = { it.id }) { front -> NavRow(front.name) }
            }
        }
    }
}

@Composable
private fun Note(text: String) {
    LightText(text = text, variant = LightTextVariant.Copy, lighten = true)
}
