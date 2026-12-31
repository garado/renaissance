package dev.garado.renaissance.search

import dev.garado.renaissance.data.AppLists

// port of the web's search palette (web/src/components/Palette.svelte)

// in the order the groups show
enum class ResultKind(val label: String) { CAMPAIGN("Campaigns"), FRONT("Fronts"), TASK("Tasks") }

data class SearchResult(
    val id: String,
    val kind: ResultKind,
    val title: String,
    // matched along with the title: "Campaign · Social", "Front", "Task · Develop app"
    val hint: String,
    val closed: Boolean,
    val status: String? = null,
    // the line under the title: the campaign's front, the task's campaign
    val sub: String = "",
)

fun searchAll(lists: AppLists, query: String, limit: Int = 50): List<SearchResult> {
    val q = query.trim().lowercase()
    if (q.isEmpty()) return emptyList()
    val words = q.split(Regex("\\s+"))
    val fronts = lists.fronts.associateBy { it.id }
    val campaigns = lists.campaigns.associateBy { it.id }

    val everything = lists.campaigns.map {
        val front = fronts[it.frontId]?.name.orEmpty()
        SearchResult(it.id, ResultKind.CAMPAIGN, it.name, "Campaign · $front", !it.live, sub = front)
    } + lists.fronts.map {
        SearchResult(it.id, ResultKind.FRONT, it.name, "Front", false)
    } + lists.tasks.map {
        val closed = it.status == "done" || it.status == "dropped"
        val campaign = it.campaignId?.let { c -> campaigns[c]?.name } ?: "Inbox"
        SearchResult(it.id, ResultKind.TASK, it.title, "Task · $campaign", closed, it.status, sub = campaign)
    }

    fun score(r: SearchResult): Int {
        val title = r.title.lowercase()
        return when {
            title.startsWith(q) -> 0
            words.all { it in title } -> 1
            else -> 2
        }
    }
    return everything
        .filter { r -> "${r.title} ${r.hint}".lowercase().let { text -> words.all { it in text } } }
        .sortedWith(compareBy<SearchResult>({ score(it) }, { it.closed }, { it.kind.ordinal }))
        .take(limit)
}

// best matches first within each group
fun groupResults(results: List<SearchResult>): List<Pair<ResultKind, List<SearchResult>>> =
    ResultKind.entries.map { kind -> kind to results.filter { it.kind == kind } }.filter { it.second.isNotEmpty() }
