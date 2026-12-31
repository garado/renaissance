package dev.garado.renaissance.ui

import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.R

// small faded line under a row's title: [progress icon] 2/6 · today · due in 5 days
@Composable
fun MetaLine(progress: String?, parts: List<String>, modifier: Modifier = Modifier) {
    if (progress == null && parts.isEmpty()) return
    val gap = 0.25f.gridUnitsAsDp()
    Row(verticalAlignment = Alignment.CenterVertically, modifier = modifier.padding(top = gap)) {
        if (progress != null) {
            InlineIcon(R.drawable.ic_progress, LightThemeTokens.typography.detail, Modifier.padding(end = gap), scale = 0.9f, lighten = true)
        }
        LightText(
            text = listOfNotNull(progress, *parts.toTypedArray()).joinToString(" · "),
            variant = LightTextVariant.Detail,
            lighten = true,
        )
    }
}
