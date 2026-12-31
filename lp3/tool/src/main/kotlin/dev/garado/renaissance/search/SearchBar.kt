package dev.garado.renaissance.search

import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightIcon
import com.thelightphone.sdk.ui.LightIcons
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.gridUnitsAsDp
import com.thelightphone.sdk.ui.lightClickable

// in place of a title bar: search icon, the query (tap to edit), × to clear
@Composable
fun SearchBar(query: String, placeholder: String, onEdit: () -> Unit, onClear: () -> Unit) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .height(3f.gridUnitsAsDp())
            .padding(horizontal = 1f.gridUnitsAsDp()),
    ) {
        LightIcon(icon = LightIcons.SEARCH, size = 1.25f, modifier = Modifier.padding(end = 0.75f.gridUnitsAsDp()))
        LightText(
            text = query.ifEmpty { placeholder },
            variant = LightTextVariant.Copy,
            lighten = query.isEmpty(),
            maxLines = 1,
            modifier = Modifier.weight(1f).lightClickable(onClick = onEdit),
        )
        if (query.isNotEmpty()) {
            LightIcon(icon = LightIcons.CLOSE, size = 1.25f, contentDescription = "Clear", modifier = Modifier.lightClickable(onClick = onClear))
        }
    }
}
