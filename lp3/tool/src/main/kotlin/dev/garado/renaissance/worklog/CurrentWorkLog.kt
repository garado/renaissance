package dev.garado.renaissance.worklog

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightIcon
import com.thelightphone.sdk.ui.LightIcons
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.gridUnitsAsDp
import com.thelightphone.sdk.ui.lightClickable
import dev.garado.renaissance.api.RunningTimer
import dev.garado.renaissance.dates.formatElapsed
import kotlinx.coroutines.delay
import java.time.Instant

// "Current work log" over the running log's name and clock, with a stop button; "None" when idle.
// tapping the text opens the recent logs.
@Composable
fun CurrentWorkLog(running: RunningTimer?, onOpen: () -> Unit, onStop: () -> Unit) {
    var now by remember { mutableStateOf(Instant.now()) }
    LaunchedEffect(running?.log?.id) {
        while (running != null) {
            now = Instant.now()
            delay(1000)
        }
    }

    Column(modifier = Modifier.fillMaxWidth()) {
        LightText(text = "Current work log", variant = LightTextVariant.Detail)
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.padding(top = 0.25f.gridUnitsAsDp()),
        ) {
            val text = if (running == null) {
                "None"
            } else {
                "${running.name} (${running.log.startedAt?.let { formatElapsed(it, now) } ?: "-"})"
            }
            LightText(
                text = text,
                variant = LightTextVariant.Copy,
                modifier = Modifier.weight(1f).lightClickable(onClick = onOpen),
            )
            if (running != null) {
                LightIcon(
                    icon = LightIcons.STOP,
                    size = 1.25f,
                    contentDescription = "Stop",
                    modifier = Modifier.padding(start = 0.5f.gridUnitsAsDp()).lightClickable(onClick = onStop),
                )
            }
        }
    }
}
