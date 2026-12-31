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
import dev.garado.renaissance.search.GroupedResults
import dev.garado.renaissance.search.SearchBar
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

@Composable
fun SearchHeader(screen: HomeScreen) {
    SearchBar(
        query = screen.searchQuery.value,
        placeholder = "Search",
        onEdit = { screen.editSearch() },
        onClear = {
            screen.searchQuery.value = ""
            screen.editSearch()
        },
    )
}

@Composable
fun SearchTab(screen: HomeScreen) {
    val loaded by screen.viewModel.data.lists.collectAsState()
    val query = screen.searchQuery.value
    val lists = (loaded as? Loaded.Ok)?.value
    val groups = remember(lists, query) { lists?.let { groupResults(searchAll(it, query)) }.orEmpty() }

    if (query.isNotBlank() && lists != null && groups.isEmpty()) {
        Note("No results")
        return
    }
    GroupedResults(groups, onPick = { r ->
        when (r.kind) {
            ResultKind.CAMPAIGN -> screen.openCampaignById(r.id)
            ResultKind.FRONT -> screen.openFrontById(r.id)
            ResultKind.TASK -> screen.openTask(r.id)
        }
    })
}
