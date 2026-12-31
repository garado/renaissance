package dev.garado.renaissance.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightIcon
import com.thelightphone.sdk.ui.LightIcons

// row chevron: the sdk arrow at one shared size
@Composable
fun Chevron(modifier: Modifier = Modifier) {
    LightIcon(icon = LightIcons.ARROW_RIGHT, size = 1f, modifier = modifier)
}
