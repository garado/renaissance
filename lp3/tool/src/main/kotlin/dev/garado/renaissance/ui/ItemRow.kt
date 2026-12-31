package dev.garado.renaissance.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant

@Composable
fun ItemRow(
    title: String,
    parts: List<String>,
    progress: String? = null,
    variant: LightTextVariant = LightTextVariant.Copy,
    maxLines: Int = Int.MAX_VALUE,
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        LightText(
            text = title,
            variant = variant,
            lineHeight = TightLineHeight,
            maxLines = maxLines,
            overflow = TextOverflow.Ellipsis,
        )
        MetaLine(progress, parts)
    }
}
