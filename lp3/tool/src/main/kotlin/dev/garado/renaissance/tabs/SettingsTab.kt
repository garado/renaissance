package dev.garado.renaissance.tabs

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.HomeScreen
import dev.garado.renaissance.ui.NavRow

@Composable
fun SettingsTab(screen: HomeScreen) {
    val vm = screen.viewModel
    val server by vm.server.collectAsState()
    val status by vm.status.collectAsState()
    val error by vm.pairError.collectAsState()

    LazyColumn(verticalArrangement = Arrangement.spacedBy(1f.gridUnitsAsDp())) {
        item { InfoField("Server", server?.host ?: "Not connected") }
        item { InfoField("Status", status.label) }
        error?.let { item { InfoField("Pairing", it) } }
        item { NavRow("Scan pairing code") { screen.scan() } }
        if (server != null) {
            item { NavRow("Check again") { vm.recheck() } }
            item { NavRow("Unpair") { vm.unpair() } }
        }
    }
}

// read-only label over value; same text styles and gap as LightTextField, without its underline
@Composable
private fun InfoField(label: String, value: String) {
    Column(modifier = Modifier.fillMaxWidth()) {
        LightText(text = label, variant = LightTextVariant.Detail)
        LightText(
            text = value,
            variant = LightTextVariant.Copy,
            modifier = Modifier.padding(top = 0.25f.gridUnitsAsDp()),
        )
    }
}
