package dev.garado.renaissance.event

import dev.garado.renaissance.ui.TightLineHeight
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.SealedLightActivity
import com.thelightphone.sdk.SimpleLightScreen
import com.thelightphone.sdk.textentry.LightTextEditResult
import com.thelightphone.sdk.ui.LightBarButton
import com.thelightphone.sdk.ui.LightBottomBar
import com.thelightphone.sdk.ui.LightIcon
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
import com.thelightphone.sdk.ui.lightClickable
import dev.garado.renaissance.api.CalendarEvent
import dev.garado.renaissance.api.EventConflict
import dev.garado.renaissance.data.AppData
import dev.garado.renaissance.data.ulid
import dev.garado.renaissance.ui.NoteField
import dev.garado.renaissance.ui.editLongText
import java.time.LocalDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.time.ZoneId

sealed interface EventEdit {
    data class Saved(val event: CalendarEvent) : EventEdit
    data object Deleted : EventEdit
}

private val FULL_UNDERLINE = LightTextFieldUnderlineStyle(widthFraction = 1f)

// event null: a new event on [day]
class EventEditScreen(
    sealedActivity: SealedLightActivity,
    private val event: CalendarEvent?,
    private val data: AppData,
    day: LocalDate = LocalDate.now(),
) : SimpleLightScreen<EventEdit>(sealedActivity) {

    private val zone = ZoneId.systemDefault()

    // made once, so a retried create doesn't make a second event
    private val newId = ulid()

    // on the screen, not in remember: the text editor takes this screen out of composition
    private var form by mutableStateOf(event?.let { eventForm(it, zone) } ?: newEventForm(day))
    private var error by mutableStateOf<String?>(null)
    private var confirmingDelete by mutableStateOf(false)
    private var busy by mutableStateOf(false)

    private fun edit(title: String, text: String, singleLine: Boolean = true, capitalize: Boolean = false, apply: (String) -> Unit) {
        editText(title = title, text = text, singleLine = singleLine, autoCapitalize = capitalize) { r ->
            if (r is LightTextEditResult.Submitted) apply(r.text)
        }
    }

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val scope = rememberCoroutineScope()

        fun save() {
            val write: suspend () -> CalendarEvent = if (event == null) {
                val create = form.create(newId, zone).getOrElse {
                    error = it.message
                    return
                }
                ({ data.createEvent(create) })
            } else {
                val patch = form.patch(event.etag, zone).getOrElse {
                    error = it.message
                    return
                }
                ({ data.saveEvent(event.id, patch) })
            }
            busy = true
            error = null
            scope.launch {
                try {
                    goBack(EventEdit.Saved(write()))
                } catch (e: CancellationException) {
                    throw e
                } catch (e: EventConflict) {
                    error = "Changed elsewhere. Go back and open it again."
                } catch (e: Exception) {
                    error = "Couldn't save: ${e.message}"
                } finally {
                    busy = false
                }
            }
        }

        fun delete() {
            val event = event ?: return
            if (!confirmingDelete) {
                confirmingDelete = true
                return
            }
            busy = true
            error = null
            scope.launch {
                try {
                    data.deleteEvent(event)
                    goBack(EventEdit.Deleted)
                } catch (e: CancellationException) {
                    throw e
                } catch (e: EventConflict) {
                    error = "Changed elsewhere. Go back and open it again."
                } catch (e: Exception) {
                    error = "Couldn't delete: ${e.message}"
                } finally {
                    busy = false
                    confirmingDelete = false
                }
            }
        }

        LightTheme(colors = themeColors) {
            Column(modifier = Modifier.fillMaxSize().background(LightThemeTokens.colors.background)) {
                LightTopBar(center = LightTopBarCenter.Text(if (event == null) "New event" else "Edit event"))
                val gap = Modifier.padding(top = 1.75f.gridUnitsAsDp())
                LightScrollView(modifier = Modifier.weight(1f).padding(start = 2f.gridUnitsAsDp())) {
                    LightTextField(
                        label = "Title", value = form.title, placeholder = "-",
                        onClick = { edit("Title", form.title, capitalize = true) { form = form.copy(title = it) } },
                        labelModifier = Modifier,
                        underlineStyleOverrides = FULL_UNDERLINE,
                    )
                    LightTextField(
                        label = "Date", value = form.date.toString(), placeholder = "",
                        labelModifier = gap,
                        onClick = {
                            edit("Date (2026-12-30)", form.date.toString()) { text ->
                                parseDate(text)?.let { form = form.withDate(it); error = null } ?: run { error = "Couldn't read that date" }
                            }
                        },
                        underlineStyleOverrides = FULL_UNDERLINE,
                    )
                    if (!form.allDay) {
                        Row(horizontalArrangement = Arrangement.spacedBy(2f.gridUnitsAsDp())) {
                            LightTextField(
                                label = "Start time", value = formatTime(form.start), placeholder = "",
                                labelModifier = gap,
                                onClick = {
                                    edit("Start time", formatTime(form.start)) { text ->
                                        parseTime(text)?.let { form = form.copy(start = it); error = null } ?: run { error = "Couldn't read that time" }
                                    }
                                },
                                modifier = Modifier.weight(1f),
                                underlineStyleOverrides = FULL_UNDERLINE,
                            )
                            LightTextField(
                                label = "End time", value = formatTime(form.end), placeholder = "",
                                labelModifier = gap,
                                onClick = {
                                    edit("End time", formatTime(form.end)) { text ->
                                        parseTime(text)?.let { form = form.copy(end = it); error = null } ?: run { error = "Couldn't read that time" }
                                    }
                                },
                                modifier = Modifier.weight(1f),
                                underlineStyleOverrides = FULL_UNDERLINE,
                            )
                        }
                    }
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 1.75f.gridUnitsAsDp())
                            .lightClickable { form = form.copy(allDay = !form.allDay) },
                    ) {
                        LightIcon(
                            icon = if (form.allDay) LightIcons.TOGGLE_STATE_ON else LightIcons.TOGGLE_STATE_OFF,
                            modifier = Modifier.padding(end = 0.75f.gridUnitsAsDp()),
                        )
                        LightText(text = "All day", variant = LightTextVariant.Copy)
                    }
                    NoteField(
                        "Notes", form.notes,
                        onClick = { editLongText("Notes", form.notes) { form = form.copy(notes = it) } },
                        modifier = gap,
                        placeholder = "Add notes",
                    )
                    (error ?: if (confirmingDelete) "Tap delete again to delete" else null)?.let {
                        LightText(text = it, variant = LightTextVariant.Detail, lineHeight = TightLineHeight, modifier = Modifier.padding(top = 1f.gridUnitsAsDp()))
                    }
                }
                LightBottomBar(
                    items = listOf(
                        if (event == null) null else LightBarButton.LightIcon(icon = LightIcons.TRASH, contentDescription = "Delete", enabled = !busy, onClick = ::delete),
                        LightBarButton.LightIcon(icon = LightIcons.CLOSE, contentDescription = "Cancel", onClick = { goBack() }),
                        LightBarButton.LightIcon(icon = LightIcons.ACCEPT, contentDescription = "Save", enabled = !busy, onClick = ::save),
                    ),
                )
            }
        }
    }
}
