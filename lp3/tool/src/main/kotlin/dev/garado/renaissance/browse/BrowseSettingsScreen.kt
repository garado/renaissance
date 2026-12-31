package dev.garado.renaissance.browse

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.SealedLightActivity
import com.thelightphone.sdk.SimpleLightScreen
import com.thelightphone.sdk.ui.LightBarButton
import com.thelightphone.sdk.ui.LightIcons
import com.thelightphone.sdk.ui.LightTheme
import com.thelightphone.sdk.ui.LightThemeController
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.LightTopBar
import com.thelightphone.sdk.ui.LightTopBarCenter
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.ui.ChoiceRow
import kotlinx.coroutines.launch

class BrowseSettingsScreen(
    sealedActivity: SealedLightActivity,
    private val store: BrowseSettingsStore,
) : SimpleLightScreen<Unit>(sealedActivity) {

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val view by store.view.collectAsState(initial = null)
        val scope = rememberCoroutineScope()

        LightTheme(colors = themeColors) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(LightThemeTokens.colors.background),
            ) {
                LightTopBar(
                    leftButton = LightBarButton.LightIcon(icon = LightIcons.BACK, onClick = { goBack() }),
                    center = LightTopBarCenter.Text("Browse"),
                )

                ChoiceRow(
                    label = "View",
                    options = BrowseView.entries,
                    selected = view,
                    optionLabel = { it.label },
                    onSelect = {
                        scope.launch {
                            store.setView(it)
                            goBack()
                        }
                    },
                    modifier = Modifier.padding(horizontal = 1f.gridUnitsAsDp()),
                )
            }
        }
    }
}
