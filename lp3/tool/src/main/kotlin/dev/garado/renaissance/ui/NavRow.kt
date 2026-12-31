package dev.garado.renaissance.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.lightClickable

@Composable
fun NavRow(label: String, parts: List<String> = emptyList(), onClick: (() -> Unit)? = null) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .let { if (onClick != null) it.lightClickable(onClick = onClick) else it },
    ) {
        Column(modifier = Modifier.weight(1f)) {
            LightText(text = label, variant = LightTextVariant.Copy, lineHeight = TightLineHeight)
            MetaLine(null, parts)
        }
        Chevron()
    }
}
