package dev.garado.renaissance.tabs

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.textentry.LightTextEditResult
import com.thelightphone.sdk.ui.LightIcon
import com.thelightphone.sdk.ui.LightIcons
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.gridUnitsAsDp
import com.thelightphone.sdk.ui.lightClickable
import dev.garado.renaissance.HomeScreen
import dev.garado.renaissance.data.Loaded
import dev.garado.renaissance.search.ResultKind
import dev.garado.renaissance.search.SearchResult
import dev.garado.renaissance.search.groupResults
import dev.garado.renaissance.search.searchAll
import dev.garado.renaissance.ui.MetaLine
import dev.garado.renaissance.ui.Note
import dev.garado.renaissance.ui.TightLineHeight

// the search tab only shows results or the keyboard: with nothing to search, it goes back
fun HomeScreen.editSearch() {
    editText(title = "Search", text = searchQuery.value, singleLine = true, autoCapitalize = false) { r ->
        if (r is LightTextEditResult.Submitted) searchQuery.value = r.text.trim()
        if (searchQuery.value.isEmpty()) leaveSearch()
    }
}

// in place of the title bar: search icon, the query (tap to edit), × to clear
@Composable
fun SearchHeader(screen: HomeScreen) {
    val query = screen.searchQuery.value
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .height(3f.gridUnitsAsDp())
            .padding(horizontal = 1f.gridUnitsAsDp()),
    ) {
        LightIcon(icon = LightIcons.SEARCH, size = 1.25f, modifier = Modifier.padding(end = 0.75f.gridUnitsAsDp()))
        LightText(
            text = query.ifEmpty { "Search" },
            variant = LightTextVariant.Copy,
            lighten = query.isEmpty(),
            maxLines = 1,
            modifier = Modifier.weight(1f).lightClickable { screen.editSearch() },
        )
        if (query.isNotEmpty()) {
            LightIcon(
                icon = LightIcons.CLOSE, size = 1.25f, contentDescription = "Clear",
                modifier = Modifier.lightClickable {
                    screen.searchQuery.value = ""
                    screen.editSearch()
                },
            )
        }
    }
}

@Composable
fun SearchTab(screen: HomeScreen) {
    val loaded by screen.viewModel.data.lists.collectAsState()
    val query = screen.searchQuery.value
    val lists = (loaded as? Loaded.Ok)?.value
    val groups = remember(lists, query) { lists?.let { groupResults(searchAll(it, query)) }.orEmpty() }
    val row = 1f.gridUnitsAsDp()

    if (query.isNotBlank() && lists != null && groups.isEmpty()) {
        Note("No results")
        return
    }
    LazyColumn {
        groups.forEachIndexed { g, (kind, results) ->
            item(key = "group-$kind") {
                LightText(
                    text = kind.label,
                    variant = LightTextVariant.Detail,
                    lighten = true,
                    modifier = Modifier.padding(top = if (g == 0) 0f.gridUnitsAsDp() else 1.5f.gridUnitsAsDp()),
                )
            }
            results.forEachIndexed { i, r ->
                item(key = "${r.kind}-${r.id}") {
                    Box(Modifier.padding(top = if (i == 0) 0.5f.gridUnitsAsDp() else row)) {
                        ResultRow(r) {
                            when (r.kind) {
                                ResultKind.CAMPAIGN -> screen.openCampaignById(r.id)
                                ResultKind.FRONT -> screen.openFrontById(r.id)
                                ResultKind.TASK -> screen.openTask(r.id)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ResultRow(r: SearchResult, onClick: () -> Unit) {
    Column(modifier = Modifier.fillMaxWidth().lightClickable(onClick = onClick)) {
        LightText(text = r.title, variant = LightTextVariant.Copy, lineHeight = TightLineHeight, lighten = r.closed, strikethrough = r.closed)
        MetaLine(null, listOf(r.sub).filter { it.isNotEmpty() }, top = 0f)
    }
}
