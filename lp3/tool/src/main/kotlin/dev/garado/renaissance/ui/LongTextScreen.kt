package dev.garado.renaissance.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewmodel.compose.viewModel
import com.thelightphone.lp3Keyboard.ui.KeyboardOptions
import com.thelightphone.lp3Keyboard.ui.LayoutOptions
import com.thelightphone.lp3Keyboard.ui.viewmodel.EnQwertyLp3KeyboardViewModel
import com.thelightphone.lp3Keyboard.ui.viewmodel.Lp3KeyboardViewModel
import com.thelightphone.lp3Keyboard.ui.viewmodel.TextFieldKeyboardCallback
import com.thelightphone.sdk.SealedLightActivity
import com.thelightphone.sdk.SimpleLightScreen
import com.thelightphone.sdk.ui.LightBarButton
import com.thelightphone.sdk.ui.LightBottomBar
import com.thelightphone.sdk.ui.LightIcons
import com.thelightphone.sdk.ui.LightTheme
import com.thelightphone.sdk.ui.LightThemeController
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.LightTopBar
import com.thelightphone.sdk.ui.LightTopBarCenter
import com.thelightphone.sdk.ui.designVerticalPxToSp
import com.thelightphone.sdk.ui.gridUnitsAsDp
import com.thelightphone.sdk.ui.keyboard.LightEmbeddedLp3Keyboard
import kotlinx.coroutines.flow.MutableStateFlow

// like the lp3 notes app; based on the sdk's TextInputEditorLayout, without its underlined field
class LongTextScreen(
    sealedActivity: SealedLightActivity,
    private val title: String,
    private val text: String,
) : SimpleLightScreen<String>(sealedActivity) {

    @Composable
    override fun Content() {
        val themeColors by LightThemeController.colors.collectAsState()
        val state = rememberTextFieldState(text)
        val capsTarget = remember { mutableStateOf<Lp3KeyboardViewModel<*>?>(null) }
        val callback = remember(state) {
            TextFieldKeyboardCallback(
                state = state,
                singleLine = false,
                onReturn = {},
                onHaptic = {},
                onCapsModeChange = { caps -> capsTarget.value?.setCapsMode(caps) },
            )
        }
        val keyboardOptions = remember {
            MutableStateFlow(KeyboardOptions(emptyList(), true, false, true, swipeEnabled = false))
        }
        val keyboard: Lp3KeyboardViewModel<*> = viewModel<EnQwertyLp3KeyboardViewModel<*>>(
            key = "LongTextScreen",
            factory = object : ViewModelProvider.Factory {
                @Suppress("UNCHECKED_CAST")
                override fun <T : ViewModel> create(modelClass: Class<T>): T =
                    EnQwertyLp3KeyboardViewModel<Unit>(
                        callback,
                        keyboardOptionsFlow = keyboardOptions,
                        optionsForLayout = { LayoutOptions(!it.isRootLayout) },
                    ) as T
            },
        )
        capsTarget.value = keyboard
        LaunchedEffect(callback) {
            snapshotFlow { state.selection to state.text.toString() }.collect { callback.updateCapsMode() }
        }
        var layout by remember { mutableStateOf<TextLayoutResult?>(null) }
        val scroll = rememberScrollState()
        LaunchedEffect(state.text.length) { scroll.scrollTo(scroll.maxValue) }

        LightTheme(colors = themeColors) {
            val colors = LightThemeTokens.colors
            val copy = LightThemeTokens.typography.copy
            val style = copy.copy(
                color = colors.content,
                fontSize = (copy.fontSize.value * 0.8f).designVerticalPxToSp(),
                lineHeight = TightLineHeight,
            )
            Column(modifier = Modifier.fillMaxSize().background(colors.background)) {
                LightTopBar(center = LightTopBarCenter.Text(title))
                Box(
                    contentAlignment = Alignment.BottomStart,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .padding(horizontal = 1f.gridUnitsAsDp()),
                ) {
                    Box(
                        modifier = Modifier
                            .verticalScroll(scroll)
                            .pointerInput(Unit) {
                                awaitEachGesture {
                                    val down = awaitFirstDown(requireUnconsumed = false)
                                    layout?.let { l -> state.edit { selection = TextRange(l.getOffsetForPosition(down.position)) } }
                                }
                            },
                    ) {
                        BasicText(text = state.text.toString(), style = style, onTextLayout = { layout = it }, modifier = Modifier.fillMaxWidth())
                        layout?.let { l ->
                            val rect = l.getCursorRect(state.selection.min.coerceIn(0, l.layoutInput.text.length))
                            Box(
                                modifier = Modifier
                                    .offset { IntOffset(rect.right.toInt(), rect.top.toInt()) }
                                    .width(2.dp)
                                    .height(with(LocalDensity.current) { rect.height.toDp() })
                                    .background(colors.content),
                            )
                        }
                    }
                }
                LightEmbeddedLp3Keyboard(
                    viewModel = keyboard,
                    additionalBottomHeight = 5f.gridUnitsAsDp(),
                    bottomBar = {
                        LightBottomBar(
                            items = listOf(
                                null,
                                LightBarButton.Text(text = "SAVE", onClick = { goBack(state.text.toString()) }),
                                LightBarButton.LightIcon(icon = LightIcons.CLOSE, contentDescription = "Cancel", onClick = { goBack() }),
                            ),
                        )
                    },
                )
            }
        }
    }
}
