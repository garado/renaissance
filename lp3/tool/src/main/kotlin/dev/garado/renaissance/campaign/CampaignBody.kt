package dev.garado.renaissance.campaign

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.Task
import dev.garado.renaissance.ui.ItemRow
import dev.garado.renaissance.ui.Note
import dev.garado.renaissance.ui.SectionLabel
import java.time.LocalDate

// counters, habits, then tasks. the labels show only when there's more than tasks.
// a campaign with none of them is handled by the screen (EmptyNote).
@Composable
fun CampaignBody(campaign: Campaign, tasks: List<Task>, today: LocalDate, onOpenTask: (Task) -> Unit) {
    val labelled = campaign.counters.isNotEmpty() || campaign.habits.isNotEmpty()
    val row = 1f.gridUnitsAsDp()
    val underLabel = 0.25f.gridUnitsAsDp()

    LazyColumn {
        var first = true
        fun label(text: String) {
            val top = if (first) 0.dp else row
            first = false
            item(key = "label-$text") { Box(Modifier.padding(top = top)) { SectionLabel(text) } }
        }
        fun <T> rows(list: List<T>, key: (T) -> String, content: @Composable (T) -> Unit) =
            section(list, key, content, firstTop = if (first) 0.dp else underLabel, row = row).also { first = false }

        if (campaign.counters.isNotEmpty()) {
            label("Counters")
            rows(campaign.counters, { "counter-${it.id}" }) { ItemRow(sentenceCase(it.name), counterParts(it)) }
        }
        if (campaign.habits.isNotEmpty()) {
            label("Habits")
            rows(campaign.habits, { "habit-${it.id}" }) { ItemRow(it.name, habitParts(it, today)) }
        }
        if (labelled) label("Tasks")
        if (tasks.isEmpty()) {
            item(key = "no-tasks") { Box(Modifier.padding(top = underLabel)) { Note("No tasks") } }
        } else {
            rows(tasks, { "task-${it.id}" }) { TaskRow(it, taskMeta(it, today)) { onOpenTask(it) } }
        }
    }
}

private fun <T> LazyListScope.section(
    list: List<T>, key: (T) -> String, content: @Composable (T) -> Unit, firstTop: Dp, row: Dp,
) {
    itemsIndexed(list, key = { _, it -> key(it) }) { i, it ->
        Box(Modifier.padding(top = if (i == 0) firstTop else row)) { content(it) }
    }
}
