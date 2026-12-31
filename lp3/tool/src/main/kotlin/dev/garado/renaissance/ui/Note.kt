package dev.garado.renaissance.ui

import androidx.compose.runtime.Composable
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant

@Composable
fun Note(text: String) {
    LightText(text = text, variant = LightTextVariant.Copy, lighten = true)
}
