package dev.garado.renaissance.schedule

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import dev.garado.renaissance.api.CalendarEvent
import dev.garado.renaissance.data.AppData
import dev.garado.renaissance.event.EventEditScreen
import dev.garado.renaissance.data.Loaded
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId

class ScheduleScreen(
    sealedActivity: SealedLightActivity,
    private val data: AppData,
) : SimpleLightScreen<Unit>(sealedActivity) {

    // on the screen, not in remember: opening a day takes this one out of composition
    private var month by mutableStateOf(YearMonth.now())

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val loaded by data.lists.collectAsState()
        val eventsVersion by data.eventsVersion.collectAsState()
        val today = remember { LocalDate.now() }
        val zone = remember { ZoneId.systemDefault() }
        var events by remember { mutableStateOf<List<CalendarEvent>>(emptyList()) }

        LaunchedEffect(month, eventsVersion) {
            events = data.eventsBetween(month.atDay(1), month.atEndOfMonth())
        }
        val lists = (loaded as? Loaded.Ok)?.value
        val marks = remember(lists, events) { dayMarks(lists, events, zone) }

        fun openDay(day: LocalDate) {
            navigateTo(screenFactory = { DayScreen(it, data, day) }) { shown -> month = shown }
        }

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
                    MonthGrid(month, today, marks, onDay = ::openDay)
                }
                LightBottomBar(
                    items = listOf(
                        LightBarButton.LightIcon(icon = LightIcons.BACK, contentDescription = "Back", onClick = { goBack() }),
                        LightBarButton.Text(text = "VIEW TODAY", onClick = { openDay(today) }),
                        LightBarButton.LightIcon(icon = LightIcons.ADD, contentDescription = "Add event", sizeUnits = 1.5f, onClick = {
                            val day = if (YearMonth.from(today) == month) today else month.atDay(1)
                            navigateTo(screenFactory = { EventEditScreen(it, null, data, day) })
                        }),
                    ),
                )
            }
        }
    }
}
