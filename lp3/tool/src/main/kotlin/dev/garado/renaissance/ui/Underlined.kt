package dev.garado.renaissance.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.TextUnit
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.designVerticalPxToDp

// selection underline: drawn under the text box, thicker and lower than the font's.
// the space is kept when not selected, so selecting doesn't shift anything.
@Composable
fun Underlined(
    text: String,
    selected: Boolean,
    modifier: Modifier = Modifier,
    variant: LightTextVariant = LightTextVariant.Copy,
    lineHeight: TextUnit = TextUnit.Unspecified,
) {
    Column(modifier = modifier.width(IntrinsicSize.Max)) {
        LightText(text = text, variant = variant, lineHeight = lineHeight)
        Box(
            Modifier
                .fillMaxWidth()
                .height(3f.designVerticalPxToDp())
                .background(if (selected) LightThemeTokens.colors.content else Color.Transparent),
        )
    }
}
