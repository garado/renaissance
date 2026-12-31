package dev.garado.renaissance.worklog

import dev.garado.renaissance.ui.TightLineHeight
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.SealedLightActivity
import com.thelightphone.sdk.SimpleLightScreen
import com.thelightphone.sdk.textentry.LightTextEditResult
import com.thelightphone.sdk.ui.LightBarButton
import com.thelightphone.sdk.ui.LightBottomBar
import com.thelightphone.sdk.ui.LightIcons
import com.thelightphone.sdk.ui.LightScrollView
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextField
import com.thelightphone.sdk.ui.LightTextFieldUnderlineStyle
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.LightTheme
import com.thelightphone.sdk.ui.LightThemeController
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.LightTopBar
import com.thelightphone.sdk.ui.LightTopBarCenter
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.data.AppData
import dev.garado.renaissance.data.Loaded
import dev.garado.renaissance.data.ulid
import dev.garado.renaissance.event.parseDate
import dev.garado.renaissance.ui.ChoiceRow
import dev.garado.renaissance.ui.NoteField
import dev.garado.renaissance.ui.editLongText
import dev.garado.renaissance.search.PickTargetScreen
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.time.LocalDate

private val FULL_UNDERLINE = LightTextFieldUnderlineStyle(widthFraction = 1f)

// a work log by hand, or a journal entry
class NewLogScreen(
    sealedActivity: SealedLightActivity,
    private val data: AppData,
) : SimpleLightScreen<Unit>(sealedActivity) {

    private val today = LocalDate.now()

    // made once, so a retried save doesn't make a second log
    private val newId = ulid()

    // on the screen, not in remember: the text editor and pickers take this screen out of composition
    private var form by mutableStateOf(LogForm(date = today))
    private var error by mutableStateOf<String?>(null)
    private var busy by mutableStateOf(false)

    private fun edit(title: String, text: String, singleLine: Boolean = true, apply: (String) -> Unit) {
        editText(title = title, text = text, singleLine = singleLine, autoCapitalize = !singleLine) { r ->
            if (r is LightTextEditResult.Submitted) apply(r.text)
        }
    }

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val loaded by data.lists.collectAsState()
        val lists = (loaded as? Loaded.Ok)?.value
        val scope = rememberCoroutineScope()
        val campaign = form.campaignId?.let { lists?.campaign(it) }
        val task = form.taskId?.let { lists?.task(it) }
        val counters = campaign?.let { countCounters(it.counters) }.orEmpty()
        val counter = counters.firstOrNull { it.id == form.counterId }

        fun pickTarget() {
            navigateTo(screenFactory = { PickTargetScreen(it, data) }) { target ->
                // a new campaign means its own counters; start on the first, with no amount
                form = if (target.campaignId == form.campaignId) {
                    form.copy(taskId = target.taskId)
                } else {
                    val first = lists?.campaign(target.campaignId)?.let { countCounters(it.counters).firstOrNull()?.id }
                    form.copy(campaignId = target.campaignId, taskId = target.taskId, counterId = first, amount = "")
                }
                error = null
            }
        }

        fun save() {
            val log = form.create(newId, today).getOrElse {
                error = it.message
                return
            }
            busy = true
            error = null
            scope.launch {
                try {
                    data.addLog(log)
                    goBack()
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    error = "Couldn't save: ${e.message}"
                } finally {
                    busy = false
                }
            }
        }

        LightTheme(colors = themeColors) {
            Column(modifier = Modifier.fillMaxSize().background(LightThemeTokens.colors.background)) {
                LightTopBar(center = LightTopBarCenter.Text("New log"))
                val gap = Modifier.padding(top = 1.75f.gridUnitsAsDp())
                LightScrollView(modifier = Modifier.weight(1f).padding(start = 2f.gridUnitsAsDp())) {
                    ChoiceRow("Type", LogType.entries, form.type, { it.label }, { form = form.copy(type = it); error = null })
                    if (form.type == LogType.WORK) {
                        LightTextField(
                            label = "For", value = task?.title ?: campaign?.name.orEmpty(), placeholder = "Campaign or task",
                            onClick = ::pickTarget, labelModifier = gap, underlineStyleOverrides = FULL_UNDERLINE,
                        )
                        if (task != null && campaign != null) {
                            LightText(
                                text = campaign.name, variant = LightTextVariant.Detail, lighten = true,
                                modifier = Modifier.padding(top = 0.25f.gridUnitsAsDp()),
                            )
                        }
                    }
                    LightTextField(
                        label = "Date", value = form.date.toString(), placeholder = "",
                        onClick = {
                            edit("Date (2026-12-30)", form.date.toString()) { text ->
                                parseDate(text)?.let { form = form.copy(date = it); error = null } ?: run { error = "Couldn't read that date" }
                            }
                        },
                        labelModifier = gap, underlineStyleOverrides = FULL_UNDERLINE,
                    )
                    if (form.type == LogType.WORK) {
                        LightTextField(
                            label = "Duration", value = form.duration, placeholder = "-",
                            onClick = { edit("Duration (1h 20m, 45m)", form.duration) { form = form.copy(duration = it.trim()) } },
                            labelModifier = gap, underlineStyleOverrides = FULL_UNDERLINE,
                        )
                        if (counters.size > 1) {
                            ChoiceRow("Counter", counters, counter, { it.name }, { form = form.copy(counterId = it.id); error = null }, modifier = gap)
                        }
                        if (counter != null) {
                            LightTextField(
                                label = if (counters.size > 1) "Amount" else counter.name, value = form.amount, placeholder = "-",
                                onClick = {
                                    edit("${counter.name} (1, 2.5, -1)", form.amount) { form = form.copy(amount = it.trim()); error = null }
                                },
                                labelModifier = gap, underlineStyleOverrides = FULL_UNDERLINE,
                            )
                        }
                    }
                    NoteField(
                        "Note", form.note,
                        onClick = { editLongText("Note", form.note) { form = form.copy(note = it) } },
                        modifier = gap,
                    )
                    error?.let {
                        LightText(text = it, variant = LightTextVariant.Detail, lineHeight = TightLineHeight, modifier = Modifier.padding(top = 1f.gridUnitsAsDp()))
                    }
                }
                LightBottomBar(
                    items = listOf(
                        null,
                        LightBarButton.LightIcon(icon = LightIcons.CLOSE, contentDescription = "Cancel", onClick = { goBack() }),
                        LightBarButton.LightIcon(icon = LightIcons.ACCEPT, contentDescription = "Save", enabled = !busy, onClick = ::save),
                    ),
                )
            }
        }
    }
}
