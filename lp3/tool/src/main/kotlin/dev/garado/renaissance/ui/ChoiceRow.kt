package dev.garado.renaissance.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.gridUnitsAsDp
import com.thelightphone.sdk.ui.lightClickable

// small label, then the options side by side; the selected one is underlined
@Composable
fun <T> ChoiceRow(
    label: String,
    options: List<T>,
    selected: T?,
    optionLabel: (T) -> String,
    onSelect: (T) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier) {
        LightText(text = label, variant = LightTextVariant.Detail)
        Row(
            horizontalArrangement = Arrangement.spacedBy(1.5f.gridUnitsAsDp()),
            modifier = Modifier.padding(top = 0.25f.gridUnitsAsDp()),
        ) {
            options.forEach { option ->
                LightText(
                    text = optionLabel(option),
                    variant = LightTextVariant.Copy,
                    underline = option == selected,
                    modifier = Modifier.lightClickable { onSelect(option) },
                )
            }
        }
    }
}
