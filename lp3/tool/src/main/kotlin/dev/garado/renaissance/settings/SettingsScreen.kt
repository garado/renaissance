package dev.garado.renaissance.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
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
import dev.garado.renaissance.HomeScreenViewModel
import dev.garado.renaissance.ScanScreen
import dev.garado.renaissance.ui.InfoField
import dev.garado.renaissance.ui.NavRow

class SettingsScreen(
    sealedActivity: SealedLightActivity,
    private val vm: HomeScreenViewModel,
) : SimpleLightScreen<Unit>(sealedActivity) {

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val server by vm.server.collectAsState()
        val status by vm.status.collectAsState()
        val error by vm.pairError.collectAsState()

        LightTheme(colors = themeColors) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(LightThemeTokens.colors.background),
            ) {
                LightTopBar(
                    leftButton = LightBarButton.LightIcon(icon = LightIcons.BACK, onClick = { goBack() }),
                    center = LightTopBarCenter.Text("Settings"),
                )
                LazyColumn(
                    verticalArrangement = Arrangement.spacedBy(1f.gridUnitsAsDp()),
                    modifier = Modifier.padding(horizontal = 1f.gridUnitsAsDp()),
                ) {
                    item { InfoField("Server", server?.host ?: "Not connected") }
                    item { InfoField("Status", status.label) }
                    error?.let { item { InfoField("Pairing", it) } }
                    item {
                        NavRow("Scan pairing code") {
                            navigateTo(screenFactory = { ScanScreen(it) }) { result -> vm.paired(result) }
                        }
                    }
                    if (server != null) {
                        item { NavRow("Force update") { vm.recheck() } }
                        item { NavRow("Unpair") { vm.unpair() } }
                    }
                }
            }
        }
    }
}
