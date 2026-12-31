package dev.garado.renaissance.search

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.gridUnitsAsDp
import com.thelightphone.sdk.ui.lightClickable
import dev.garado.renaissance.ui.MetaLine
import dev.garado.renaissance.ui.TightLineHeight
import androidx.compose.foundation.layout.Box

// title, then what it belongs to; faded and struck through when done or dropped
@Composable
fun ResultRow(r: SearchResult, onClick: () -> Unit) {
    Column(modifier = Modifier.fillMaxWidth().lightClickable(onClick = onClick)) {
        LightText(text = r.title, variant = LightTextVariant.Copy, lineHeight = TightLineHeight, lighten = r.closed, strikethrough = r.closed)
        MetaLine(null, listOf(r.sub).filter { it.isNotEmpty() }, top = 0f)
    }
}

// groups under small faded headings, best matches first in each
@Composable
fun GroupedResults(groups: List<Pair<ResultKind, List<SearchResult>>>, onPick: (SearchResult) -> Unit, modifier: Modifier = Modifier) {
    val row = 1f.gridUnitsAsDp()
    LazyColumn(modifier = modifier) {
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
                    Box(Modifier.padding(top = if (i == 0) 0.5f.gridUnitsAsDp() else row)) { ResultRow(r) { onPick(r) } }
                }
            }
        }
    }
}
