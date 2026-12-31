package dev.garado.renaissance.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant

@Composable
fun ItemRow(title: String, parts: List<String>, progress: String? = null) {
    Column(modifier = Modifier.fillMaxWidth()) {
        LightText(text = title, variant = LightTextVariant.Copy, lineHeight = TightLineHeight)
        MetaLine(progress, parts)
    }
}
