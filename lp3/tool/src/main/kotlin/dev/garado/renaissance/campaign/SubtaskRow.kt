package dev.garado.renaissance.campaign

import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.R
import dev.garado.renaissance.api.ChecklistItem
import dev.garado.renaissance.ui.InlineIcon
import dev.garado.renaissance.ui.TightLineHeight

// a checklist item: open or done mark, then its text (faded and struck through when done)
@Composable
fun SubtaskRow(item: ChecklistItem) {
    val copy = LightThemeTokens.typography.copy
    Row(modifier = Modifier.fillMaxWidth()) {
        InlineIcon(
            if (item.done) R.drawable.ic_task_done else R.drawable.ic_task_todo,
            copy,
            Modifier.padding(top = 0.25f.gridUnitsAsDp(), end = 0.75f.gridUnitsAsDp()),
            lighten = item.done,
            contentDescription = if (item.done) "Done" else "Open",
        )
        LightText(
            text = item.text,
            variant = LightTextVariant.Copy,
            lighten = item.done,
            strikethrough = item.done,
            lineHeight = TightLineHeight,
        )
    }
}
