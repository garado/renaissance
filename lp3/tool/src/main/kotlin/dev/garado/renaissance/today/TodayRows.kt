package dev.garado.renaissance.today

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.designVerticalPxToDp
import com.thelightphone.sdk.ui.gridUnitsAsDp
import com.thelightphone.sdk.ui.lightClickable
import dev.garado.renaissance.R
import dev.garado.renaissance.api.CalendarEvent
import dev.garado.renaissance.ui.InlineIcon
import dev.garado.renaissance.ui.MetaLine
import dev.garado.renaissance.ui.TightLineHeight
import java.time.LocalDate
import java.time.ZoneId

@Composable
private fun TodayRow(
    mark: Int?,
    title: String,
    parts: List<String>,
    done: Boolean = false,
    onMark: (() -> Unit)? = null,
    onClick: (() -> Unit)? = null,
    markTop: Float = 0.25f,
    metaTop: Float = 0.25f,
) {
    val copy = LightThemeTokens.typography.copy
    val markBox = Modifier
        .let { if (onMark != null) it.lightClickable(onClick = onMark) else it }
        .padding(top = markTop.gridUnitsAsDp(), end = 0.75f.gridUnitsAsDp())
    Row(modifier = Modifier.fillMaxWidth()) {
        if (mark != null) {
            InlineIcon(mark, copy, markBox, lighten = done)
        } else {
            Box(markBox.size((copy.fontSize.value * 0.8f).designVerticalPxToDp()))
        }
        Column(modifier = Modifier.weight(1f).let { if (onClick != null) it.lightClickable(onClick = onClick) else it }) {
            LightText(text = title, variant = LightTextVariant.Copy, lineHeight = TightLineHeight, lighten = done, strikethrough = done)
            MetaLine(null, parts, top = metaTop)
        }
    }
}

@Composable
fun TodayItemRow(item: TodayItem, onTick: (() -> Unit)?, onClick: () -> Unit) {
    val mark = when {
        item.kind == TodayKind.CAMPAIGN -> null
        item.done -> R.drawable.ic_task_done
        item.status == "started" -> R.drawable.ic_task_started
        else -> R.drawable.ic_task_todo
    }
    TodayRow(
        mark, item.name, listOf(item.sub, item.label).filter { it.isNotEmpty() },
        done = item.done,
        onMark = if (item.tick == Tick.NONE) null else onTick,
        onClick = onClick,
    )
}

@Composable
fun TodayEventRow(event: CalendarEvent, day: LocalDate, zone: ZoneId, onClick: () -> Unit) {
    TodayRow(
        R.drawable.ic_calendar, event.title.ifEmpty { "-" }, listOf(eventWhen(event, day, zone)).filter { it.isNotEmpty() },
        onClick = onClick,
        markTop = 0.4f,
        metaTop = 0f,
    )
}
