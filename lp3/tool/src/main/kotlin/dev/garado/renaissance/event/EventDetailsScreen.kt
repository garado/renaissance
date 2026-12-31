package dev.garado.renaissance.event

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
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
import dev.garado.renaissance.ui.InfoField
import java.time.ZoneId

class EventDetailsScreen(
    sealedActivity: SealedLightActivity,
    private val event: CalendarEvent,
) : SimpleLightScreen<Unit>(sealedActivity) {

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val lines = remember { eventWhenLines(event, ZoneId.systemDefault()) }

        LightTheme(colors = themeColors) {
            Column(modifier = Modifier.fillMaxSize().background(LightThemeTokens.colors.background)) {
                LightTopBar(
                    leftButton = LightBarButton.LightIcon(icon = LightIcons.BACK, contentDescription = "Back", onClick = { goBack() }),
                    center = LightTopBarCenter.Text(event.title.ifEmpty { "-" }),
                    // editing comes later
                    rightButton = LightBarButton.LightIcon(icon = LightIcons.PENCIL, contentDescription = "Edit", sizeUnits = 1.25f, onClick = {}),
                )
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 1f.gridUnitsAsDp()),
                ) {
                    InfoField("Date and time", lines.joinToString("\n").ifEmpty { "-" })
                }
                LightBottomBar(
                    items = listOf(
                        LightBarButton.Text(text = "VIEW EVENT NOTES", onClick = {
                            navigateTo(screenFactory = { EventNotesScreen(it, event) })
                        }),
                    ),
                )
            }
        }
    }
}
