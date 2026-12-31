package dev.garado.renaissance.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.gridUnitsAsDp
import com.thelightphone.sdk.ui.lightClickable

// label over value; same text styles and gap as LightTextField, without its underline.
// tappable when onClick is set.
@Composable
fun InfoField(label: String, value: String, modifier: Modifier = Modifier, onClick: (() -> Unit)? = null) {
    Column(modifier = modifier.fillMaxWidth().let { if (onClick != null) it.lightClickable(onClick = onClick) else it }) {
        LightText(text = label, variant = LightTextVariant.Detail)
        LightText(
            text = value,
            variant = LightTextVariant.Copy,
            modifier = Modifier.padding(top = 0.25f.gridUnitsAsDp()),
        )
    }
}
