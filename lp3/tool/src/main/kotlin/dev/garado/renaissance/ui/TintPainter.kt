package dev.garado.renaissance.ui

import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.painter.Painter

// draws [inner] in one colour. LightBarButton.Icon draws its painter untinted,
// so our own drawables would stay black in the dark theme without this.
class TintPainter(private val inner: Painter, private val color: Color) : Painter() {
    override val intrinsicSize: Size get() = inner.intrinsicSize

    override fun DrawScope.onDraw() {
        with(inner) { draw(size, colorFilter = ColorFilter.tint(color)) }
    }
}
