package dev.garado.renaissance.schedule

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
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
fun MonthGrid(month: YearMonth, today: LocalDate) {
    Column(verticalArrangement = Arrangement.spacedBy(1.5f.gridUnitsAsDp())) {
        Row(modifier = Modifier.fillMaxWidth()) {
            WEEKDAY_INITIALS.forEach { Cell(it) }
        }
        monthWeeks(month).forEach { week ->
            Row(modifier = Modifier.fillMaxWidth()) {
                week.forEach { day -> Cell(day?.dayOfMonth?.toString().orEmpty(), underline = day == today) }
            }
        }
    }
}

@Composable
private fun androidx.compose.foundation.layout.RowScope.Cell(text: String, underline: Boolean = false) {
    Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.Center) {
        LightText(text = text, variant = LightTextVariant.Copy, underline = underline)
    }
}
