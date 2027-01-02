package com.imagine.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object ImagineColors {
    val VoidObsidian = Color(0xFF07090F)
    val DeepSlate = Color(0xFF0D1322)
    val ElevatedGlassTop = Color(0xF2181F31)
    val ElevatedGlassBottom = Color(0xFA080B14)
    val GlassWell = Color(0x990A0E18)
    val GlassBorder = Color(0x22FFFFFF)
    val GlassBorderStrong = Color(0x3DFFFFFF)
    val CyanAccent = Color(0xFF38BDF8)
    val CyanGlow = Color(0x4D38BDF8)
    val LiveEmerald = Color(0xFF22C55E)
    val MintGlow = Color(0xFF4ADE80)
    val CoralRose = Color(0xFFFB7185)
    val AmberGold = Color(0xFFFBBF24)
    val TextPrimary = Color(0xFFFFFFFF)
    val TextSecondary = Color(0xFFA1A1AA)
    val TextMuted = Color(0xFF71717A)
}

private val ImagineColorScheme = darkColorScheme(
    primary = ImagineColors.CyanAccent,
    onPrimary = ImagineColors.VoidObsidian,
    secondary = Color(0xFFA855F7),
    background = ImagineColors.VoidObsidian,
    onBackground = ImagineColors.TextPrimary,
    surface = ImagineColors.DeepSlate,
    onSurface = ImagineColors.TextPrimary,
    surfaceVariant = Color(0xFF131B2E),
    onSurfaceVariant = ImagineColors.TextSecondary,
    error = ImagineColors.CoralRose
)

@Composable
fun ImagineTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = ImagineColorScheme,
        typography = MaterialTheme.typography.copy(
            headlineLarge = TextStyle(
                fontFamily = FontFamily.SansSerif,
                fontWeight = FontWeight.Bold,
                fontSize = 30.sp,
                lineHeight = 36.sp,
                letterSpacing = (-0.5).sp,
                color = ImagineColors.TextPrimary
            ),
            titleLarge = TextStyle(
                fontFamily = FontFamily.SansSerif,
                fontWeight = FontWeight.SemiBold,
                fontSize = 20.sp,
                color = ImagineColors.TextPrimary
            ),
            titleMedium = TextStyle(
                fontFamily = FontFamily.SansSerif,
                fontWeight = FontWeight.SemiBold,
                fontSize = 16.sp,
                color = ImagineColors.TextPrimary
            ),
            bodyMedium = TextStyle(
                fontFamily = FontFamily.SansSerif,
                fontWeight = FontWeight.Normal,
                fontSize = 14.sp,
                color = ImagineColors.TextSecondary
            ),
            labelMedium = TextStyle(
                fontFamily = FontFamily.SansSerif,
                fontWeight = FontWeight.SemiBold,
                fontSize = 12.sp,
                color = ImagineColors.TextPrimary
            )
        ),
        content = content
    )
}
