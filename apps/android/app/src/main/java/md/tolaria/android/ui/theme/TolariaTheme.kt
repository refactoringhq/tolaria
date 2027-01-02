package md.tolaria.android.ui.theme

import android.graphics.Color as AndroidColor
import android.os.Build
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import md.tolaria.android.R
import md.tolaria.android.model.ColorPalettePreset
import md.tolaria.android.model.ThemeMode

val InterFontFamily = FontFamily(
    Font(R.font.inter_regular, weight = FontWeight.Normal, style = FontStyle.Normal),
    Font(R.font.inter_italic, weight = FontWeight.Normal, style = FontStyle.Italic),
    Font(R.font.inter_medium, weight = FontWeight.Medium, style = FontStyle.Normal),
    Font(R.font.inter_semibold, weight = FontWeight.SemiBold, style = FontStyle.Normal),
    Font(R.font.inter_bold, weight = FontWeight.Bold, style = FontStyle.Normal),
)

val InterTightFontFamily = FontFamily(
    Font(R.font.inter_tight_semibold, weight = FontWeight.SemiBold, style = FontStyle.Normal),
    Font(R.font.inter_tight_bold, weight = FontWeight.Bold, style = FontStyle.Normal),
    Font(R.font.inter_tight_extrabold, weight = FontWeight.ExtraBold, style = FontStyle.Normal),
)

/**
 * Pixel-matched typography from refactoringhq/tolaria-ui/public/prototypes/android/design.css:
 * - Inter Tight ExtraBold (800) for Collection titles (36sp) and Welcome title (41sp)
 * - Inter Tight SemiBold/Bold (650-700) for Date section headers (19sp), Editor headings, and Sheet headers (22sp)
 * - Inter (400-600) for note titles (16sp), snippets (14sp), timestamps (12sp tnum), and UI controls
 */
val TolariaTypography = Typography(
    displayLarge = TextStyle(
        fontFamily = InterTightFontFamily,
        fontWeight = FontWeight.ExtraBold,
        fontSize = 41.sp,
        lineHeight = 42.sp,
        letterSpacing = 0.sp,
    ),
    displaySmall = TextStyle(
        fontFamily = InterTightFontFamily,
        fontWeight = FontWeight.ExtraBold,
        fontSize = 36.sp,
        lineHeight = 41.sp,
        letterSpacing = 0.sp,
    ),
    headlineMedium = TextStyle(
        fontFamily = InterTightFontFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 26.sp,
        lineHeight = 31.sp,
        letterSpacing = 0.sp,
    ),
    headlineSmall = TextStyle(
        fontFamily = InterTightFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 19.sp,
        lineHeight = 25.sp,
        letterSpacing = 0.sp,
    ),
    titleLarge = TextStyle(
        fontFamily = InterTightFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 22.sp,
        lineHeight = 28.sp,
        letterSpacing = 0.sp,
    ),
    titleMedium = TextStyle(
        fontFamily = InterFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 22.sp,
        letterSpacing = (-0.16).sp,
    ),
    bodyLarge = TextStyle(
        fontFamily = InterFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 16.sp,
        lineHeight = 23.sp,
        letterSpacing = (-0.16).sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = InterFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        letterSpacing = (-0.14).sp,
    ),
    labelLarge = TextStyle(
        fontFamily = InterFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 14.sp,
        lineHeight = 19.sp,
        letterSpacing = 0.sp,
    ),
    labelMedium = TextStyle(
        fontFamily = InterFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 12.sp,
        lineHeight = 18.sp,
        letterSpacing = 0.sp,
        fontFeatureSettings = "tnum",
    ),
)

val TolariaShapes = Shapes(
    extraSmall = RoundedCornerShape(7.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(18.dp),
    large = RoundedCornerShape(24.dp),
    extraLarge = RoundedCornerShape(28.dp),
)

@Composable
fun TolariaTheme(
    themeMode: ThemeMode = ThemeMode.SYSTEM,
    palette: ColorPalettePreset = ColorPalettePreset.TOLARIA,
    content: @Composable () -> Unit,
) {
    val darkTheme = when (themeMode) {
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
    }

    val context = LocalContext.current
    DisposableEffect(context, darkTheme) {
        runCatching {
            val activity = context as? ComponentActivity
            if (activity != null) {
                val statusStyle = if (darkTheme) {
                    SystemBarStyle.dark(AndroidColor.TRANSPARENT)
                } else {
                    SystemBarStyle.light(AndroidColor.TRANSPARENT, AndroidColor.TRANSPARENT)
                }
                val navStyle = if (darkTheme) {
                    SystemBarStyle.dark(AndroidColor.TRANSPARENT)
                } else {
                    SystemBarStyle.light(AndroidColor.TRANSPARENT, AndroidColor.argb(0x14, 0x19, 0x19, 0x1B))
                }
                activity.enableEdgeToEdge(statusBarStyle = statusStyle, navigationBarStyle = navStyle)
            }
        }
        onDispose {}
    }

    val colorScheme = if (palette == ColorPalettePreset.DYNAMIC && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        if (darkTheme) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
    } else {
        tolariaColorScheme(palette, darkTheme)
    }

    val baseExtended = if (darkTheme) TolariaDarkExtended else TolariaLightExtended
    val extended = baseExtended.copy(
        paper = colorScheme.surface,
        tile = colorScheme.surfaceContainerLowest,
        panel = colorScheme.surfaceContainerLow,
        well = colorScheme.surfaceContainer,
        line = colorScheme.outlineVariant,
        outline = colorScheme.outline,
        textHeading = colorScheme.onSurface,
        textSecondary = colorScheme.onSurfaceVariant,
    )

    CompositionLocalProvider(LocalTolariaColors provides extended) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = TolariaTypography,
            shapes = TolariaShapes,
            content = content,
        )
    }
}
