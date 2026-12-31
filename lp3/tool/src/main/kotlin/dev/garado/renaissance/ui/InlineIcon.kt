package dev.garado.renaissance.ui

import androidx.annotation.DrawableRes
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.designVerticalPxToDp

// one of our own drawables (res/drawable), sized to sit in a line of text of [style]
@Composable
fun InlineIcon(
    @DrawableRes icon: Int,
    style: TextStyle,
    modifier: Modifier = Modifier,
    scale: Float = 0.8f,
    lighten: Boolean = false,
    contentDescription: String? = null,
) {
    val colors = LightThemeTokens.colors
    Icon(
        painter = painterResource(icon),
        contentDescription = contentDescription,
        tint = if (lighten) colors.contentSecondary else colors.content,
        modifier = modifier.size((style.fontSize.value * scale).designVerticalPxToDp()),
    )
}
