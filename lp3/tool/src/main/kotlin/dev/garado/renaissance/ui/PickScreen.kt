package dev.garado.renaissance.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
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

data class PickOption(val id: String, val label: String, val sub: String = "")

// a list to pick one from; goes back with the picked id
class PickScreen(
    sealedActivity: SealedLightActivity,
    private val title: String,
    private val options: List<PickOption>,
) : SimpleLightScreen<String>(sealedActivity) {

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        LightTheme(colors = themeColors) {
            Column(modifier = Modifier.fillMaxSize().background(LightThemeTokens.colors.background)) {
                LightTopBar(
                    leftButton = LightBarButton.LightIcon(icon = LightIcons.BACK, contentDescription = "Back", onClick = { goBack() }),
                    center = LightTopBarCenter.Text(title),
                )
                LazyColumn(
                    verticalArrangement = Arrangement.spacedBy(1f.gridUnitsAsDp()),
                    modifier = Modifier.weight(1f).padding(horizontal = 1f.gridUnitsAsDp()),
                ) {
                    items(options, key = { it.id }) { o ->
                        NavRow(o.label, listOf(o.sub).filter { it.isNotEmpty() }) { goBack(o.id) }
                    }
                }
            }
        }
    }
}
