package dev.garado.renaissance.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import com.thelightphone.sdk.SimpleLightScreen
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.gridUnitsAsDp
import com.thelightphone.sdk.ui.lightClickable

// long text in a form: a wrapping paragraph, no underline. tapping opens editLongText.
@Composable
fun NoteField(label: String, text: String, onClick: () -> Unit, modifier: Modifier = Modifier, placeholder: String = "Add a note") {
    Column(modifier = modifier.fillMaxWidth().lightClickable(onClick = onClick)) {
        LightText(text = label, variant = LightTextVariant.Detail)
        LightText(
            text = text.trim().ifEmpty { placeholder },
            variant = LightTextVariant.Copy,
            lighten = text.isBlank(),
            lineHeight = TightLineHeight,
            maxLines = 5,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 0.25f.gridUnitsAsDp()),
        )
    }
}

// opens LongTextScreen; onSave gets the text only on SAVE
fun SimpleLightScreen<*>.editLongText(title: String, text: String, onSave: (String) -> Unit) {
    navigateTo(screenFactory = { LongTextScreen(it, title, text) }) { saved -> onSave(saved) }
}
