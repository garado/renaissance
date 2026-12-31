package dev.garado.renaissance.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.gridUnitsAsDp
import com.thelightphone.sdk.ui.lightClickable

// options wrap onto more lines when they don't fit
@OptIn(ExperimentalLayoutApi::class)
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
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(1.5f.gridUnitsAsDp()),
            verticalArrangement = Arrangement.spacedBy(0.25f.gridUnitsAsDp()),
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
