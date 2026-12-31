package dev.garado.renaissance.schedule

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.SealedLightActivity
import com.thelightphone.sdk.SimpleLightScreen
import com.thelightphone.sdk.ui.LightBarButton
import com.thelightphone.sdk.ui.LightBottomBar
import com.thelightphone.sdk.ui.LightIcons
import com.thelightphone.sdk.ui.LightTheme
import com.thelightphone.sdk.ui.LightThemeController
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.LightTopBar
import com.thelightphone.sdk.ui.LightTopBarCenter
import com.thelightphone.sdk.ui.gridUnitsAsDp
import java.time.LocalDate
import java.time.YearMonth

class ScheduleScreen(sealedActivity: SealedLightActivity) : SimpleLightScreen<Unit>(sealedActivity) {

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val today = remember { LocalDate.now() }
        var month by remember { mutableStateOf(YearMonth.from(today)) }

        LightTheme(colors = themeColors) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(LightThemeTokens.colors.background),
            ) {
                LightTopBar(
                    leftButton = LightBarButton.LightIcon(icon = LightIcons.BACK, contentDescription = "Previous month", onClick = { month = month.minusMonths(1) }),
                    center = LightTopBarCenter.Text(monthTitle(month)),
                    rightButton = LightBarButton.LightIcon(icon = LightIcons.ARROW_RIGHT, contentDescription = "Next month", onClick = { month = month.plusMonths(1) }),
                )
                Box(modifier = Modifier.weight(1f).padding(start = 1f.gridUnitsAsDp(), end = 1f.gridUnitsAsDp(), top = 1.5f.gridUnitsAsDp())) {
                    MonthGrid(month, today)
                }
                LightBottomBar(
                    items = listOf(
                        LightBarButton.LightIcon(icon = LightIcons.BACK, contentDescription = "Back", onClick = { goBack() }),
                        LightBarButton.Text(text = "VIEW TODAY", onClick = { month = YearMonth.from(today) }),
                        // adding events comes later
                        LightBarButton.LightIcon(icon = LightIcons.ADD, contentDescription = "Add", sizeUnits = 1.5f, onClick = {}),
                    ),
                )
            }
        }
    }
}
