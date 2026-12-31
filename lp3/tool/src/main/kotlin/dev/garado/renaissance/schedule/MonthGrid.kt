package dev.garado.renaissance.schedule

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.ui.unit.em
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.ui.graphics.Color
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.designVerticalPxToDp
import com.thelightphone.sdk.ui.lightClickable
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.gridUnitsAsDp
import java.time.LocalDate
import java.time.YearMonth

@Composable
fun MonthGrid(
    month: YearMonth,
    today: LocalDate,
    marks: Map<LocalDate, DayMarks>,
    modifier: Modifier = Modifier,
    onDay: (LocalDate) -> Unit = {},
) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(0.3f.gridUnitsAsDp())) {
        Row(modifier = Modifier.fillMaxWidth()) {
            WEEKDAY_INITIALS.forEach { Cell(it, marks = null) }
        }
        monthWeeks(month).forEach { week ->
            Row(modifier = Modifier.fillMaxWidth()) {
                week.forEach { day ->
                    Cell(
                        day?.dayOfMonth?.toString().orEmpty(),
                        underline = day == today,
                        marks = if (day == today) DayMarks() else day?.let { marks[it] } ?: DayMarks(),
                        onClick = day?.let { { onDay(it) } },
                    )
                }
            }
        }
    }
}

@Composable
private fun Mark(text: String, modifier: Modifier = Modifier) {
    LightText(text = text, variant = LightTextVariant.Detail, lineHeight = 1.em, modifier = modifier)
}

// marks null: the weekday row. day cells always keep the underline and marks space so rows stay even
@Composable
private fun RowScope.Cell(text: String, underline: Boolean = false, marks: DayMarks?, onClick: (() -> Unit)? = null) {
    Column(
        modifier = Modifier.weight(1f).let { if (onClick != null) it.lightClickable(onClick = onClick) else it },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(modifier = Modifier.width(IntrinsicSize.Max)) {
            LightText(text = text, variant = LightTextVariant.Copy, lineHeight = 1.1.em)
            if (marks != null) {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .height(3f.designVerticalPxToDp())
                        .background(if (underline) LightThemeTokens.colors.content else Color.Transparent),
                )
            }
        }
        if (marks != null) {
            Row(modifier = Modifier.offset(y = (-0.25f).gridUnitsAsDp())) {
                // a bullet sits lower than an asterisk in this font
                if (marks.event) Mark("•", Modifier.offset(y = (-0.25f).gridUnitsAsDp()))
                if (marks.event && marks.task) Mark(" ")
                if (marks.task) Mark("*")
                if (!marks.event && !marks.task) Mark(" ")
            }
        }
    }
}
