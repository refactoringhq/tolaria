package md.tolaria.android.ui.theme

import androidx.compose.material3.ColorScheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import md.tolaria.android.model.ColorPalettePreset
import md.tolaria.android.model.Tone

/**
 * Normal Tolaria colors derived directly from src/styles/palette.css (TOL-406)
 * and apps/mobile/src/ui/theme/desktopThemes.generated.json.
 */
object TolariaPalette {
    val White = Color(0xFFFFFFFF)
    val Gray50Light = Color(0xFFFAF9F7)
    val Gray75Light = Color(0xFFF3F2EE)
    val Gray100Light = Color(0xFFF9F9F6)
    val Gray150Light = Color(0xFFF0EFEC)
    val Gray175Light = Color(0xFFE9E7E2)
    val Gray200Light = Color(0xFFEAE9E6)
    val Gray300Light = Color(0xFFDBDAD6)
    val Gray400 = Color(0xFFAAA7A2)
    val Gray500 = Color(0xFF8A8782)
    val Gray600 = Color(0xFF6E6B66)
    val Gray700 = Color(0xFF55524D)
    val Gray800 = Color(0xFF32302B)
    val Gray900 = Color(0xFF25231F)
    val Gray950 = Color(0xFF191713)
    val Gray975 = Color(0xFF12110F)

    val Gray100Dark = Color(0xFFF7F6F2)
    val Gray200Dark = Color(0xFFE1DFDB)

    val Blue50 = Color(0xFFE8EFFF)
    val Blue100 = Color(0xFFE4EDFF)
    val Blue200 = Color(0xFFCBDDFE)
    val Blue400 = Color(0xFF7EA9FF)
    val Blue500 = Color(0xFF155DFF)
    val Blue600 = Color(0xFF0041D3)
    val Blue700 = Color(0xFF13398C)
    val Blue800 = Color(0xFF172A50)
    val Blue900 = Color(0xFF0E1B35)
    val Blue950 = Color(0xFF091124)

    val Green50 = Color(0xFFEBF6F0)
    val Green400 = Color(0xFF44C782)
    val Green600 = Color(0xFF007F49)
    val Green800 = Color(0xFF014F2C)

    val Orange25 = Color(0xFFFFF7EB)
    val Orange400 = Color(0xFFFA8923)
    val Orange500 = Color(0xFFD9730D)
    val Orange575 = Color(0xFFB95500)
    val Orange800 = Color(0xFF603000)

    val Yellow25 = Color(0xFFFFF9E3)
    val Yellow400 = Color(0xFFDC9E08)
    val Yellow500 = Color(0xFFD69E2E)
    val Yellow575 = Color(0xFF9D6800)
    val Yellow800 = Color(0xFF543A00)

    val Purple50 = Color(0xFFF2EDFA)
    val Purple400 = Color(0xFFB196FF)
    val Purple600 = Color(0xFF7D50D8)
    val Purple700 = Color(0xFF622DB9)

    val Red50 = Color(0xFFFCECEC)
    val Red400 = Color(0xFFFF7F76)
    val Red600 = Color(0xFFD4202B)
    val Red700 = Color(0xFFA50116)
    val Red800 = Color(0xFF741D1C)

    val Teal50 = Color(0xFFEAF5F4)
    val Teal400 = Color(0xFF37C1BF)
    val Teal600 = Color(0xFF027C7B)
    val Teal800 = Color(0xFF024B4A)

    val Pink50 = Color(0xFFFBECEF)
    val Pink400 = Color(0xFFFF73B4)
    val Pink600 = Color(0xFFC8267F)
    val Pink700 = Color(0xFF9C015F)
}

@Immutable
data class TolariaExtendedColors(
    val paper: Color,
    val tile: Color,
    val panel: Color,
    val well: Color,
    val line: Color,
    val textHeading: Color,
    val textSecondary: Color,
    val textFaint: Color,
    val gold: Color,
    val syntaxHeading: Color,
    val syntaxKey: Color,
    val syntaxValue: Color,
    val syntaxLink: Color,
    val syntaxCode: Color,
    val syntaxCodeBg: Color,
    val syntaxMuted: Color,
    val warningBg: Color,
    val warningText: Color,
    val successBg: Color,
    val successText: Color,
    val errorBg: Color,
    val errorText: Color,
    val dark: Boolean,
) {
    fun toneInk(tone: Tone): Color = if (dark) {
        when (tone) {
            Tone.BLUE -> TolariaPalette.Blue400
            Tone.GREEN -> TolariaPalette.Green400
            Tone.ORANGE -> TolariaPalette.Orange400
            Tone.PURPLE -> TolariaPalette.Purple400
            Tone.RED -> TolariaPalette.Red400
            Tone.YELLOW -> TolariaPalette.Yellow400
            Tone.TEAL -> TolariaPalette.Teal400
            Tone.PINK -> TolariaPalette.Pink400
            Tone.GRAY -> TolariaPalette.Gray400
        }
    } else {
        when (tone) {
            Tone.BLUE -> TolariaPalette.Blue500
            Tone.GREEN -> TolariaPalette.Green600
            Tone.ORANGE -> TolariaPalette.Orange575
            Tone.PURPLE -> TolariaPalette.Purple600
            Tone.RED -> TolariaPalette.Red600
            Tone.YELLOW -> TolariaPalette.Yellow575
            Tone.TEAL -> TolariaPalette.Teal600
            Tone.PINK -> TolariaPalette.Pink600
            Tone.GRAY -> TolariaPalette.Gray600
        }
    }

    fun toneContainer(tone: Tone): Color = if (dark) {
        when (tone) {
            Tone.BLUE -> TolariaPalette.Blue800
            Tone.GREEN -> TolariaPalette.Green800
            Tone.ORANGE -> TolariaPalette.Orange800
            Tone.PURPLE -> TolariaPalette.Purple700
            Tone.RED -> TolariaPalette.Red800
            Tone.YELLOW -> TolariaPalette.Yellow800
            Tone.TEAL -> TolariaPalette.Teal800
            Tone.PINK -> TolariaPalette.Pink700
            Tone.GRAY -> TolariaPalette.Gray800
        }
    } else {
        when (tone) {
            Tone.BLUE -> TolariaPalette.Blue50
            Tone.GREEN -> TolariaPalette.Green50
            Tone.ORANGE -> TolariaPalette.Orange25
            Tone.PURPLE -> TolariaPalette.Purple50
            Tone.RED -> TolariaPalette.Red50
            Tone.YELLOW -> TolariaPalette.Yellow25
            Tone.TEAL -> TolariaPalette.Teal50
            Tone.PINK -> TolariaPalette.Pink50
            Tone.GRAY -> TolariaPalette.Gray150Light
        }
    }
}

val TolariaLightExtended = TolariaExtendedColors(
    paper = TolariaPalette.Gray75Light,
    tile = TolariaPalette.White,
    panel = TolariaPalette.Gray50Light,
    well = TolariaPalette.Gray175Light,
    line = TolariaPalette.Gray200Light,
    textHeading = TolariaPalette.Gray800,
    textSecondary = TolariaPalette.Gray600,
    textFaint = TolariaPalette.Gray500,
    gold = TolariaPalette.Yellow500,
    syntaxHeading = Color(0xFF0969DA),
    syntaxKey = Color(0xFFC9383E),
    syntaxValue = Color(0xFF2A7E4F),
    syntaxLink = Color(0xFF0969DA),
    syntaxCode = Color(0xFFC9383E),
    syntaxCodeBg = Color(0x26AFB8C1),
    syntaxMuted = Color(0xFF636C76),
    warningBg = Color(0xFFFDEACC),
    warningText = Color(0xFF725000),
    successBg = TolariaPalette.Green50,
    successText = TolariaPalette.Green600,
    errorBg = TolariaPalette.Red50,
    errorText = TolariaPalette.Red600,
    dark = false,
)

val TolariaDarkExtended = TolariaExtendedColors(
    paper = TolariaPalette.Gray950,
    tile = TolariaPalette.Gray900,
    panel = Color(0xFF1F1D19),
    well = TolariaPalette.Gray800,
    line = TolariaPalette.Gray800,
    textHeading = TolariaPalette.Gray100Dark,
    textSecondary = TolariaPalette.Gray400,
    textFaint = TolariaPalette.Gray500,
    gold = TolariaPalette.Yellow400,
    syntaxHeading = Color(0xFF83B2FF),
    syntaxKey = Color(0xFFFFA6A3),
    syntaxValue = Color(0xFF8EDFAE),
    syntaxLink = Color(0xFF83B2FF),
    syntaxCode = Color(0xFFFFA6A3),
    syntaxCodeBg = Color(0x29A7B0BD),
    syntaxMuted = Color(0xFF9C9488),
    warningBg = Color(0xFF38280C),
    warningText = Color(0xFFF2BE62),
    successBg = TolariaPalette.Green800,
    successText = TolariaPalette.Green400,
    errorBg = TolariaPalette.Red700,
    errorText = TolariaPalette.Red400,
    dark = true,
)

fun tolariaColorScheme(preset: ColorPalettePreset, dark: Boolean): ColorScheme = when (preset) {
    ColorPalettePreset.JADE -> if (dark) jadeDarkScheme else jadeLightScheme
    ColorPalettePreset.IRIS -> if (dark) irisDarkScheme else irisLightScheme
    ColorPalettePreset.CLAY -> if (dark) clayDarkScheme else clayLightScheme
    ColorPalettePreset.TOLARIA, ColorPalettePreset.DYNAMIC ->
        if (dark) tolariaDarkColorScheme else tolariaLightColorScheme
}

val tolariaLightColorScheme = lightColorScheme(
    primary = TolariaPalette.Blue500,
    onPrimary = TolariaPalette.White,
    primaryContainer = TolariaPalette.Blue50,
    onPrimaryContainer = TolariaPalette.Blue700,
    secondary = TolariaPalette.Gray700,
    onSecondary = TolariaPalette.White,
    secondaryContainer = TolariaPalette.Gray150Light,
    onSecondaryContainer = TolariaPalette.Gray800,
    tertiary = TolariaPalette.Purple600,
    onTertiary = TolariaPalette.White,
    tertiaryContainer = TolariaPalette.Purple50,
    onTertiaryContainer = TolariaPalette.Purple700,
    background = TolariaPalette.Gray75Light,
    onBackground = TolariaPalette.Gray800,
    surface = TolariaPalette.Gray75Light,
    onSurface = TolariaPalette.Gray800,
    surfaceVariant = TolariaPalette.Gray175Light,
    onSurfaceVariant = TolariaPalette.Gray600,
    surfaceContainerLowest = TolariaPalette.White,
    surfaceContainerLow = TolariaPalette.Gray50Light,
    surfaceContainer = TolariaPalette.Gray175Light,
    surfaceContainerHigh = TolariaPalette.Gray200Light,
    surfaceContainerHighest = TolariaPalette.Gray300Light,
    outline = TolariaPalette.Gray500,
    outlineVariant = TolariaPalette.Gray200Light,
    error = TolariaPalette.Red600,
    onError = TolariaPalette.White,
    errorContainer = TolariaPalette.Red50,
    onErrorContainer = TolariaPalette.Red700,
)

val tolariaDarkColorScheme = darkColorScheme(
    primary = TolariaPalette.Blue400,
    onPrimary = TolariaPalette.Blue950,
    primaryContainer = TolariaPalette.Blue800,
    onPrimaryContainer = TolariaPalette.Blue100,
    secondary = TolariaPalette.Gray400,
    onSecondary = TolariaPalette.Gray950,
    secondaryContainer = TolariaPalette.Gray800,
    onSecondaryContainer = TolariaPalette.Gray200Dark,
    tertiary = TolariaPalette.Purple400,
    onTertiary = Color(0xFF1D1730),
    tertiaryContainer = TolariaPalette.Purple700,
    onTertiaryContainer = Color(0xFFEDEAFF),
    background = TolariaPalette.Gray950,
    onBackground = TolariaPalette.Gray200Dark,
    surface = TolariaPalette.Gray950,
    onSurface = TolariaPalette.Gray200Dark,
    surfaceVariant = TolariaPalette.Gray800,
    onSurfaceVariant = TolariaPalette.Gray400,
    surfaceContainerLowest = TolariaPalette.Gray900,
    surfaceContainerLow = Color(0xFF1F1D19),
    surfaceContainer = TolariaPalette.Gray800,
    surfaceContainerHigh = Color(0xFF3A3833),
    surfaceContainerHighest = TolariaPalette.Gray700,
    outline = TolariaPalette.Gray500,
    outlineVariant = TolariaPalette.Gray800,
    error = TolariaPalette.Red400,
    onError = Color(0xFF2E1210),
    errorContainer = TolariaPalette.Red800,
    onErrorContainer = Color(0xFFFFE6E4),
)

private val jadeLightScheme = tolariaLightColorScheme.copy(
    primary = Color(0xFF006A5D),
    primaryContainer = Color(0xFFB4F1DE),
    onPrimaryContainer = Color(0xFF004B40),
    background = Color(0xFFEFF5F0),
    surface = Color(0xFFEFF5F0),
    surfaceContainerLowest = Color(0xFFFCFEFB),
    surfaceContainerLow = Color(0xFFF5FBF6),
    surfaceContainer = Color(0xFFDEEAE4),
)

private val jadeDarkScheme = tolariaDarkColorScheme.copy(
    primary = Color(0xFF7ED9C6),
    onPrimary = Color(0xFF00372F),
    primaryContainer = Color(0xFF005145),
    onPrimaryContainer = Color(0xFFBCF6E8),
    background = Color(0xFF0E1513),
    surface = Color(0xFF0E1513),
    surfaceContainerLowest = Color(0xFF19221F),
    surfaceContainer = Color(0xFF26332F),
)

private val irisLightScheme = tolariaLightColorScheme.copy(
    primary = Color(0xFF6448AB),
    primaryContainer = Color(0xFFE5DCFF),
    onPrimaryContainer = Color(0xFF3D2577),
    background = Color(0xFFF2EFFA),
    surface = Color(0xFFF2EFFA),
    surfaceContainerLowest = Color(0xFFFFFBFF),
    surfaceContainer = Color(0xFFE9E3F3),
)

private val irisDarkScheme = tolariaDarkColorScheme.copy(
    primary = Color(0xFFCFBDFF),
    onPrimary = Color(0xFF361574),
    primaryContainer = Color(0xFF4A2D8E),
    onPrimaryContainer = Color(0xFFEADFFF),
    background = Color(0xFF14121B),
    surface = Color(0xFF14121B),
    surfaceContainerLowest = Color(0xFF211F2A),
    surfaceContainer = Color(0xFF302D3B),
)

private val clayLightScheme = tolariaLightColorScheme.copy(
    primary = Color(0xFF944622),
    primaryContainer = Color(0xFFFFDBCA),
    onPrimaryContainer = Color(0xFF6F2E12),
    background = Color(0xFFFCF0EA),
    surface = Color(0xFFFCF0EA),
    surfaceContainerLowest = Color(0xFFFFFBF9),
    surfaceContainer = Color(0xFFF3E2D9),
)

private val clayDarkScheme = tolariaDarkColorScheme.copy(
    primary = Color(0xFFFFB591),
    onPrimary = Color(0xFF542000),
    primaryContainer = Color(0xFF723516),
    onPrimaryContainer = Color(0xFFFFDED0),
    background = Color(0xFF1E1310),
    surface = Color(0xFF1E1310),
    surfaceContainerLowest = Color(0xFF2B201E),
    surfaceContainer = Color(0xFF392A26),
)

val LocalTolariaColors = staticCompositionLocalOf { TolariaLightExtended }
