package dev.garado.renaissance.campaign

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.gridUnitsAsDp
import com.thelightphone.sdk.ui.lightClickable
import dev.garado.renaissance.R
import dev.garado.renaissance.api.Task
import dev.garado.renaissance.ui.InlineIcon
import dev.garado.renaissance.ui.MetaLine
import dev.garado.renaissance.ui.TightLineHeight

// status mark, title (+ blocked mark), then subtasks · scheduled · due
@Composable
fun TaskRow(task: Task, meta: TaskMeta, onClick: () -> Unit) {
    val copy = LightThemeTokens.typography.copy
    val gap = 0.25f.gridUnitsAsDp()
    val done = task.status == "done"
    val mark = when (task.status) {
        "done" -> R.drawable.ic_task_done
        "started" -> R.drawable.ic_task_started
        else -> R.drawable.ic_task_todo
    }

    Row(modifier = Modifier.fillMaxWidth().lightClickable(onClick = onClick)) {
        // top-aligned with the title, not centred on title + meta
        InlineIcon(mark, copy, Modifier.padding(top = gap, end = 0.75f.gridUnitsAsDp()), lighten = done, contentDescription = task.status)
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                LightText(
                    text = task.title,
                    variant = LightTextVariant.Copy,
                    lighten = done,
                    strikethrough = done,
                    lineHeight = TightLineHeight,
                    modifier = Modifier.weight(1f, fill = false),
                )
                if (task.blocked) {
                    InlineIcon(R.drawable.ic_blocked, copy, Modifier.padding(start = gap), contentDescription = "Blocked")
                }
            }
            MetaLine(meta.progress, meta.parts)
        }
    }
}
