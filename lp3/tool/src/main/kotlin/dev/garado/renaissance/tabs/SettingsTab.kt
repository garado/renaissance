package dev.garado.renaissance.tabs

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightIcon
import com.thelightphone.sdk.ui.LightIcons
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.gridUnitsAsDp
import com.thelightphone.sdk.ui.lightClickable
import dev.garado.renaissance.HomeScreen

@Composable
fun SettingsTab(screen: HomeScreen) {
    val vm = screen.viewModel
    val server by vm.server.collectAsState()
    val status by vm.status.collectAsState()
    val error by vm.pairError.collectAsState()

    LazyColumn {
        item { InfoField("Server", server?.host ?: "Not connected", first = true) }
        item { InfoField("Status", status.label) }
        error?.let { item { InfoField("Pairing", it) } }
        item { NavRow("Scan pairing code") { screen.scan() } }
        if (server != null) {
            item { NavRow("Check again") { vm.recheck() } }
            item { NavRow("Unpair") { vm.unpair() } }
        }
    }
}

// read-only label over value; same text styles and gaps as LightTextField, without its underline
@Composable
private fun InfoField(label: String, value: String, first: Boolean = false) {
    Column(modifier = Modifier.fillMaxWidth().padding(top = if (first) 0f.gridUnitsAsDp() else 1f.gridUnitsAsDp())) {
        LightText(text = label, variant = LightTextVariant.Detail)
        LightText(
            text = value,
            variant = LightTextVariant.Copy,
            modifier = Modifier.padding(top = 0.25f.gridUnitsAsDp()),
        )
    }
}

@Composable
private fun NavRow(label: String, onClick: () -> Unit) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .lightClickable(onClick = onClick)
            .padding(top = 1f.gridUnitsAsDp()),
    ) {
        LightText(text = label, variant = LightTextVariant.Copy, modifier = Modifier.weight(1f))
        LightIcon(icon = LightIcons.ARROW_RIGHT, size = 1.5f)
    }
}
