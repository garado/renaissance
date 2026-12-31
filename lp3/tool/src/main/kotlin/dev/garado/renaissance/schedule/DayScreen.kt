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
import dev.garado.renaissance.campaign.CampaignDetailsScreen
import dev.garado.renaissance.campaign.CampaignTaskDetailsScreen
import dev.garado.renaissance.data.AppData
import dev.garado.renaissance.event.EventEditScreen
import dev.garado.renaissance.event.EventDetailsScreen
import dev.garado.renaissance.today.DayList
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale

private val TITLE = DateTimeFormatter.ofPattern("EEE MMM d", Locale.US)

// one day; goes back with the month it ended on, so the grid shows it
class DayScreen(
    sealedActivity: SealedLightActivity,
    private val data: AppData,
    private val start: LocalDate,
) : SimpleLightScreen<YearMonth>(sealedActivity) {

    // on the screen, not in remember: opening another screen takes this one out of composition
    private var day by mutableStateOf(start)

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val eventsVersion by data.eventsVersion.collectAsState()
        var events by remember { mutableStateOf<List<CalendarEvent>>(emptyList()) }

        LaunchedEffect(day, eventsVersion) {
            events = data.eventsBetween(day, day)
        }

        LightTheme(colors = themeColors) {
            Column(modifier = Modifier.fillMaxSize().background(LightThemeTokens.colors.background)) {
                LightTopBar(
                    leftButton = LightBarButton.LightIcon(icon = LightIcons.BACK, contentDescription = "Previous day", onClick = { day = day.minusDays(1) }),
                    center = LightTopBarCenter.Text(day.format(TITLE)),
                    rightButton = LightBarButton.LightIcon(icon = LightIcons.ARROW_RIGHT, contentDescription = "Next day", onClick = { day = day.plusDays(1) }),
                )
                Box(modifier = Modifier.weight(1f).padding(horizontal = 1f.gridUnitsAsDp())) {
                    DayList(
                        data, day, events,
                        onOpenTask = { id -> navigateTo(screenFactory = { CampaignTaskDetailsScreen(it, id, data) }) },
                        onOpenCampaign = { id -> navigateTo(screenFactory = { CampaignDetailsScreen(it, id, data) }) },
                        onOpenEvent = { e -> navigateTo(screenFactory = { EventDetailsScreen(it, e, data) }) },
                    )
                }
                LightBottomBar(
                    items = listOf(
                        LightBarButton.LightIcon(icon = LightIcons.BACK, contentDescription = "Back", onClick = { goBack(YearMonth.from(day)) }),
                        LightBarButton.Text(text = "VIEW MONTH", onClick = { goBack(YearMonth.from(day)) }),
                        LightBarButton.LightIcon(icon = LightIcons.ADD, contentDescription = "Add event", sizeUnits = 1.5f, onClick = {
                            navigateTo(screenFactory = { EventEditScreen(it, null, data, day) })
                        }),
                    ),
                )
            }
        }
    }
}
