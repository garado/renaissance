package dev.garado.renaissance.ui

import androidx.compose.runtime.Composable
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant

@Composable
fun SectionLabel(text: String) {
    LightText(text = text, variant = LightTextVariant.Detail)
}
