package dev.garado.renaissance.search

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
import com.thelightphone.sdk.textentry.LightTextEditResult
import com.thelightphone.sdk.ui.LightTheme
import com.thelightphone.sdk.ui.LightThemeController
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.data.AppLists
import dev.garado.renaissance.data.Loaded
import dev.garado.renaissance.data.AppData
import dev.garado.renaissance.ui.Note

// what a work log is for: a campaign, or a task (and so its campaign)
data class LogTarget(val campaignId: String, val taskId: String?)

// live campaigns and open tasks in a campaign (a log needs one)
fun searchTargets(lists: AppLists, query: String): List<SearchResult> =
    searchAll(lists, query).filter {
        !it.closed && when (it.kind) {
            ResultKind.CAMPAIGN -> true
            ResultKind.TASK -> lists.task(it.id)?.campaignId != null
            ResultKind.FRONT -> false
        }
    }

// starts on the keyboard; only ever shows results or the keyboard, like the search tab
class PickTargetScreen(
    sealedActivity: SealedLightActivity,
    private val data: AppData,
) : SimpleLightScreen<LogTarget>(sealedActivity) {

    // on the screen, not in remember: the text editor takes this screen out of composition
    private var query by mutableStateOf("")
    private var asked = false

    private fun edit() {
        editText(title = "Campaign or task", text = query, singleLine = true, autoCapitalize = false) { r ->
            if (r is LightTextEditResult.Submitted) query = r.text.trim()
            if (query.isEmpty()) goBack()
        }
    }

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val loaded by data.lists.collectAsState()
        val lists = (loaded as? Loaded.Ok)?.value
        val groups = remember(lists, query) { lists?.let { groupResults(searchTargets(it, query)) }.orEmpty() }

        LaunchedEffect(Unit) {
            if (!asked) {
                asked = true
                edit()
            }
        }

        LightTheme(colors = themeColors) {
            Column(modifier = Modifier.fillMaxSize().background(LightThemeTokens.colors.background)) {
                SearchBar(
                    query = query,
                    placeholder = "Campaign or task",
                    onEdit = ::edit,
                    onClear = {
                        query = ""
                        edit()
                    },
                )
                Box(modifier = Modifier.weight(1f).padding(horizontal = 1f.gridUnitsAsDp())) {
                    if (query.isNotEmpty() && lists != null && groups.isEmpty()) {
                        Note("No results")
                    } else {
                        GroupedResults(groups, onPick = { r ->
                            val task = if (r.kind == ResultKind.TASK) lists?.task(r.id) else null
                            val campaignId = task?.campaignId ?: r.id.takeIf { r.kind == ResultKind.CAMPAIGN }
                            if (campaignId != null) goBack(LogTarget(campaignId, task?.id))
                        })
                    }
                }
            }
        }
    }
}
