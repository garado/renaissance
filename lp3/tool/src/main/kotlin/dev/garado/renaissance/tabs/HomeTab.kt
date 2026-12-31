package dev.garado.renaissance.tabs

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import dev.garado.renaissance.HomeScreen
import dev.garado.renaissance.worklog.CurrentWorkLog
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Composable
fun HomeTab(screen: HomeScreen) {
    val data = screen.viewModel.data
    val running by data.running.collectAsState()
    val scope = rememberCoroutineScope()

    CurrentWorkLog(
        running = running,
        onOpen = { screen.openWorkLogs() },
        onStop = {
            scope.launch {
                try {
                    data.stopWorkLog()
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    // stays shown as running; nothing else to show yet
                }
            }
        },
    )
}
