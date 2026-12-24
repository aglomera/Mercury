package com.mercury.remote.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable

private val MercuryDarkColors = darkColorScheme(
    primary = MercuryAccent,
    onPrimary = MercuryBg,
    secondary = MercuryOk,
    background = MercuryBg,
    onBackground = MercuryText,
    surface = MercurySurface,
    onSurface = MercuryText,
    surfaceVariant = MercurySurfaceAlt,
    onSurfaceVariant = MercuryMuted,
    outline = MercuryBorder,
    error = MercuryDanger,
)

@Composable
fun MercuryTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = MercuryDarkColors,
        content = content,
    )
}
