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
 * Exact Tolaria Android design tokens from refactoringhq/tolaria-ui:
 * public/shared/variables.css + public/prototypes/android/design.css + android.html.
 */
object TolariaPalette {
    val White = Color(0xFFFFFFFF)
    val Black = Color(0xFF000000)

    // Neutral light surfaces (design.css #tolaria-android[data-palette=""])
    val TileLight = Color(0xFFFFFFFF)
    val PaperLight = Color(0xFFF6F6F5)
    val PanelLight = Color(0xFFFAFAF9)
    val WellLight = Color(0xFFEFEFEE)
    val LineLight = Color(0xFFE8E8E6)
    val OutlineLight = Color(0xFFA6A6AA)
    val TextLight = Color(0xFF19191B)
    val SubLight = Color(0xFF585960)
    val DimLight = Color(0xFF6B6C74)

    // Neutral dark surfaces (design.css #tolaria-android[data-palette=""])
    val TileDark = Color(0xFF1C1C1F)
    val PaperDark = Color(0xFF141416)
    val PanelDark = Color(0xFF222225)
    val WellDark = Color(0xFF2B2B30)
    val LineDark = Color(0xFF333337)
    val OutlineDark = Color(0xFF7E7E85)
    val TextDark = Color(0xFFF4F4F5)
    val SubDark = Color(0xFFBBBBC2)
    val DimDark = Color(0xFFA3A4AD)

    // Refactoring Blue ramp (variables.css)
    val Blue50 = Color(0xFFF0F5FF)
    val Blue100 = Color(0xFFDDE9FF)
    val Blue200 = Color(0xFFC5D9FF)
    val Blue300 = Color(0xFFA1C1FF)
    val Blue400 = Color(0xFF6E9EFF)
    val Blue500 = Color(0xFF155DFF)
    val Blue600 = Color(0xFF155DFF)
    val Blue700 = Color(0xFF0A4DE1)
    val Blue800 = Color(0xFF083EB9)
    val BlueDarkTint = Color(0xFF8AB2FF)
    val BlueDarkContainer = Color(0xFF20375E)
    val BlueDarkContainerInk = Color(0xFFC5DCFF)
    val Blue950 = Color(0xFF091124)

    // Semantic colors (variables.css + design.css)
    val Red50 = Color(0xFFFFF2F1)
    val Red100 = Color(0xFFFFE2DF)
    val Red300 = Color(0xFFFFA39E)
    val Red600 = Color(0xFFE1002C)
    val Red700 = Color(0xFFBD0023)
    val Red800 = Color(0xFF9F001C)
    val RedDarkBg = Color(0xFF421D2B)

    val Orange50 = Color(0xFFFFF6F3)
    val Orange100 = Color(0xFFFFEBE2)
    val Orange300 = Color(0xFFFFB494)
    val Orange600 = Color(0xFFEA5400)
    val OrangeDarkBg = Color(0xFF4F3112)
    val AccentALight = Color(0xFFFFF2DF)

    val Yellow50 = Color(0xFFFEFBF2)
    val Yellow200 = Color(0xFFFCECC5)
    val Yellow300 = Color(0xFFFCDC98)
    val Yellow400 = Color(0xFFF9C75B)
    val Yellow500 = Color(0xFFF0B100)
    val Yellow600 = Color(0xFFC88C00)
    val Yellow800 = Color(0xFF815000)

    val Green50 = Color(0xFFF2FAF7)
    val Green100 = Color(0xFFE0F3EB)
    val Green200 = Color(0xFFC3E8DA)
    val Green300 = Color(0xFF97DBC2)
    val Green600 = Color(0xFF009170)
    val Green700 = Color(0xFF00755A)
    val Green800 = Color(0xFF005D47)
    val GreenDarkBg = Color(0xFF143C33)

    val Purple50 = Color(0xFFF9F5FF)
    val Purple100 = Color(0xFFF2E7FF)
    val Purple300 = Color(0xFFD4AFFF)
    val Purple600 = Color(0xFF9600E9)
    val Purple700 = Color(0xFF8000C9)
    val PurpleDarkBg = Color(0xFF3B2A63)
    val AccentBLight = Color(0xFFEFE8FC)

    val Pink50 = Color(0xFFFFF2F4)
    val Pink300 = Color(0xFFFFAFC4)
    val Pink600 = Color(0xFFE03278)
    val PinkDarkBg = Color(0xFF4F0926)

    val Teal50 = Color(0xFFF2FAF7)
    val Teal300 = Color(0xFF5AC6A4)
    val Teal600 = Color(0xFF00755A)
    val TealDarkBg = Color(0xFF004D3A)
}

@Immutable
data class TolariaExtendedColors(
    val paper: Color,
    val tile: Color,
    val panel: Color,
    val well: Color,
    val line: Color,
    val outline: Color,
    val textHeading: Color,
    val textSecondary: Color,
    val textFaint: Color,
    val gold: Color,
    val accentA: Color,
    val accentB: Color,
    val accentC: Color,
    val markBg: Color,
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
    val diffAddBg: Color,
    val diffAddFg: Color,
    val diffRemoveBg: Color,
    val diffRemoveFg: Color,
    val dark: Boolean,
) {
    fun toneInk(tone: Tone): Color = if (dark) {
        when (tone) {
            Tone.BLUE -> TolariaPalette.BlueDarkTint
            Tone.GREEN -> TolariaPalette.Green300
            Tone.ORANGE -> TolariaPalette.Orange300
            Tone.PURPLE -> TolariaPalette.Purple300
            Tone.RED -> TolariaPalette.Red300
            Tone.YELLOW -> TolariaPalette.Yellow400
            Tone.TEAL -> TolariaPalette.Teal300
            Tone.PINK -> TolariaPalette.Pink300
            Tone.GRAY -> TolariaPalette.DimDark
        }
    } else {
        when (tone) {
            Tone.BLUE -> TolariaPalette.Blue500
            Tone.GREEN -> TolariaPalette.Green700
            Tone.ORANGE -> TolariaPalette.Orange600
            Tone.PURPLE -> TolariaPalette.Purple600
            Tone.RED -> TolariaPalette.Red600
            Tone.YELLOW -> TolariaPalette.Yellow600
            Tone.TEAL -> TolariaPalette.Teal600
            Tone.PINK -> TolariaPalette.Pink600
            Tone.GRAY -> TolariaPalette.SubLight
        }
    }

    fun toneContainer(tone: Tone): Color = if (dark) {
        when (tone) {
            Tone.BLUE -> TolariaPalette.BlueDarkContainer
            Tone.GREEN -> TolariaPalette.GreenDarkBg
            Tone.ORANGE -> TolariaPalette.OrangeDarkBg
            Tone.PURPLE -> TolariaPalette.PurpleDarkBg
            Tone.RED -> TolariaPalette.RedDarkBg
            Tone.YELLOW -> TolariaPalette.Yellow800.copy(alpha = 0.45f)
            Tone.TEAL -> TolariaPalette.TealDarkBg
            Tone.PINK -> TolariaPalette.PinkDarkBg
            Tone.GRAY -> TolariaPalette.WellDark
        }
    } else {
        when (tone) {
            Tone.BLUE -> TolariaPalette.Blue50
            Tone.GREEN -> TolariaPalette.Green100
            Tone.ORANGE -> TolariaPalette.AccentALight
            Tone.PURPLE -> TolariaPalette.AccentBLight
            Tone.RED -> TolariaPalette.Red100
            Tone.YELLOW -> TolariaPalette.Yellow200
            Tone.TEAL -> TolariaPalette.Teal50
            Tone.PINK -> TolariaPalette.Pink50
            Tone.GRAY -> TolariaPalette.WellLight
        }
    }
}

val TolariaLightExtended = TolariaExtendedColors(
    paper = TolariaPalette.PaperLight,
    tile = TolariaPalette.TileLight,
    panel = TolariaPalette.PanelLight,
    well = TolariaPalette.WellLight,
    line = TolariaPalette.LineLight,
    outline = TolariaPalette.OutlineLight,
    textHeading = TolariaPalette.TextLight,
    textSecondary = TolariaPalette.SubLight,
    textFaint = TolariaPalette.DimLight,
    gold = TolariaPalette.Yellow600,
    accentA = TolariaPalette.AccentALight,
    accentB = TolariaPalette.AccentBLight,
    accentC = TolariaPalette.Blue50,
    markBg = TolariaPalette.Yellow200,
    syntaxHeading = Color(0xFF0A4DE1),
    syntaxKey = Color(0xFFE1002C),
    syntaxValue = Color(0xFF00755A),
    syntaxLink = Color(0xFF155DFF),
    syntaxCode = Color(0xFFE1002C),
    syntaxCodeBg = Color(0xFFEFEFEE),
    syntaxMuted = Color(0xFF6B6C74),
    warningBg = TolariaPalette.AccentALight,
    warningText = TolariaPalette.Orange600,
    successBg = TolariaPalette.Green50,
    successText = TolariaPalette.Green700,
    errorBg = TolariaPalette.Red50,
    errorText = TolariaPalette.Red600,
    diffAddBg = TolariaPalette.Green50,
    diffAddFg = TolariaPalette.Green800,
    diffRemoveBg = TolariaPalette.Red50,
    diffRemoveFg = TolariaPalette.Red800,
    dark = false,
)

val TolariaDarkExtended = TolariaExtendedColors(
    paper = TolariaPalette.PaperDark,
    tile = TolariaPalette.TileDark,
    panel = TolariaPalette.PanelDark,
    well = TolariaPalette.WellDark,
    line = TolariaPalette.LineDark,
    outline = TolariaPalette.OutlineDark,
    textHeading = TolariaPalette.TextDark,
    textSecondary = TolariaPalette.SubDark,
    textFaint = TolariaPalette.DimDark,
    gold = TolariaPalette.Yellow400,
    accentA = TolariaPalette.OrangeDarkBg,
    accentB = TolariaPalette.PurpleDarkBg,
    accentC = TolariaPalette.BlueDarkContainer,
    markBg = TolariaPalette.Yellow800,
    syntaxHeading = Color(0xFF8AB2FF),
    syntaxKey = Color(0xFFFFA39E),
    syntaxValue = Color(0xFF97DBC2),
    syntaxLink = Color(0xFF8AB2FF),
    syntaxCode = Color(0xFFFFA39E),
    syntaxCodeBg = Color(0xFF2B2B30),
    syntaxMuted = Color(0xFFA3A4AD),
    warningBg = TolariaPalette.OrangeDarkBg,
    warningText = TolariaPalette.Orange300,
    successBg = TolariaPalette.GreenDarkBg,
    successText = TolariaPalette.Green300,
    errorBg = TolariaPalette.RedDarkBg,
    errorText = TolariaPalette.Red300,
    diffAddBg = Color(0xFF143129),
    diffAddFg = Color(0xFFC3E8DA),
    diffRemoveBg = Color(0xFF391C22),
    diffRemoveFg = Color(0xFFFFCAC6),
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
    secondary = TolariaPalette.SubLight,
    onSecondary = TolariaPalette.White,
    secondaryContainer = TolariaPalette.WellLight,
    onSecondaryContainer = TolariaPalette.TextLight,
    tertiary = TolariaPalette.Purple600,
    onTertiary = TolariaPalette.White,
    tertiaryContainer = TolariaPalette.Purple50,
    onTertiaryContainer = TolariaPalette.Purple700,
    background = TolariaPalette.PaperLight,
    onBackground = TolariaPalette.TextLight,
    surface = TolariaPalette.PaperLight,
    onSurface = TolariaPalette.TextLight,
    surfaceVariant = TolariaPalette.WellLight,
    onSurfaceVariant = TolariaPalette.SubLight,
    surfaceContainerLowest = TolariaPalette.TileLight,
    surfaceContainerLow = TolariaPalette.PanelLight,
    surfaceContainer = TolariaPalette.WellLight,
    surfaceContainerHigh = TolariaPalette.LineLight,
    surfaceContainerHighest = Color(0xFFDCDCD8),
    outline = TolariaPalette.OutlineLight,
    outlineVariant = TolariaPalette.LineLight,
    error = TolariaPalette.Red600,
    onError = TolariaPalette.White,
    errorContainer = TolariaPalette.Red50,
    onErrorContainer = TolariaPalette.Red700,
)

val tolariaDarkColorScheme = darkColorScheme(
    primary = TolariaPalette.BlueDarkTint,
    onPrimary = TolariaPalette.Blue950,
    primaryContainer = TolariaPalette.BlueDarkContainer,
    onPrimaryContainer = TolariaPalette.BlueDarkContainerInk,
    secondary = TolariaPalette.SubDark,
    onSecondary = TolariaPalette.PaperDark,
    secondaryContainer = TolariaPalette.WellDark,
    onSecondaryContainer = TolariaPalette.TextDark,
    tertiary = TolariaPalette.Purple300,
    onTertiary = Color(0xFF1D1730),
    tertiaryContainer = TolariaPalette.PurpleDarkBg,
    onTertiaryContainer = Color(0xFFEDEAFF),
    background = TolariaPalette.PaperDark,
    onBackground = TolariaPalette.TextDark,
    surface = TolariaPalette.PaperDark,
    onSurface = TolariaPalette.TextDark,
    surfaceVariant = TolariaPalette.WellDark,
    onSurfaceVariant = TolariaPalette.SubDark,
    surfaceContainerLowest = TolariaPalette.TileDark,
    surfaceContainerLow = TolariaPalette.PanelDark,
    surfaceContainer = TolariaPalette.WellDark,
    surfaceContainerHigh = Color(0xFF333337),
    surfaceContainerHighest = Color(0xFF424248),
    outline = TolariaPalette.OutlineDark,
    outlineVariant = TolariaPalette.LineDark,
    error = TolariaPalette.Red300,
    onError = Color(0xFF31000B),
    errorContainer = TolariaPalette.RedDarkBg,
    onErrorContainer = Color(0xFFFFE6E4),
)

private val jadeLightScheme = tolariaLightColorScheme.copy(
    primary = Color(0xFF006A5D),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFB4F1DE),
    onPrimaryContainer = Color(0xFF004B40),
    background = Color(0xFFEFF5F0),
    surface = Color(0xFFEFF5F0),
    onSurface = Color(0xFF18201E),
    onSurfaceVariant = Color(0xFF454F4C),
    surfaceContainerLowest = Color(0xFFFCFEFB),
    surfaceContainerLow = Color(0xFFF5FBF6),
    surfaceContainer = Color(0xFFDEEAE4),
    outline = Color(0xFF85928D),
    outlineVariant = Color(0xFFD5DFD9),
)

private val jadeDarkScheme = tolariaDarkColorScheme.copy(
    primary = Color(0xFF7ED9C6),
    onPrimary = Color(0xFF00372F),
    primaryContainer = Color(0xFF005145),
    onPrimaryContainer = Color(0xFFBCF6E8),
    background = Color(0xFF0E1513),
    surface = Color(0xFF0E1513),
    onSurface = Color(0xFFE0EAE5),
    onSurfaceVariant = Color(0xFFC2CDC7),
    surfaceContainerLowest = Color(0xFF19221F),
    surfaceContainerLow = Color(0xFF151E1C),
    surfaceContainer = Color(0xFF26332F),
    outline = Color(0xFF83958F),
    outlineVariant = Color(0xFF374640),
)

private val irisLightScheme = tolariaLightColorScheme.copy(
    primary = Color(0xFF6448AB),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFE5DCFF),
    onPrimaryContainer = Color(0xFF3D2577),
    background = Color(0xFFF2EFFA),
    surface = Color(0xFFF2EFFA),
    onSurface = Color(0xFF211E29),
    onSurfaceVariant = Color(0xFF4E495B),
    surfaceContainerLowest = Color(0xFFFFFBFF),
    surfaceContainerLow = Color(0xFFF9F6FF),
    surfaceContainer = Color(0xFFE9E3F3),
    outline = Color(0xFF8A8299),
    outlineVariant = Color(0xFFD9D4E4),
)

private val irisDarkScheme = tolariaDarkColorScheme.copy(
    primary = Color(0xFFCFBDFF),
    onPrimary = Color(0xFF361574),
    primaryContainer = Color(0xFF4A2D8E),
    onPrimaryContainer = Color(0xFFEADFFF),
    background = Color(0xFF14121B),
    surface = Color(0xFF14121B),
    onSurface = Color(0xFFE8E1EF),
    onSurfaceVariant = Color(0xFFCDC6DA),
    surfaceContainerLowest = Color(0xFF211F2A),
    surfaceContainerLow = Color(0xFF1D1B24),
    surfaceContainer = Color(0xFF302D3B),
    outline = Color(0xFF8E879E),
    outlineVariant = Color(0xFF423E4B),
)

private val clayLightScheme = tolariaLightColorScheme.copy(
    primary = Color(0xFF944622),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFFFDBCA),
    onPrimaryContainer = Color(0xFF6F2E12),
    background = Color(0xFFFCF0EA),
    surface = Color(0xFFFCF0EA),
    onSurface = Color(0xFF2B1D18),
    onSurfaceVariant = Color(0xFF5B4943),
    surfaceContainerLowest = Color(0xFFFFFBF9),
    surfaceContainerLow = Color(0xFFFFF6F1),
    surfaceContainer = Color(0xFFF3E2D9),
    outline = Color(0xFF9B867D),
    outlineVariant = Color(0xFFE9D8CD),
)

private val clayDarkScheme = tolariaDarkColorScheme.copy(
    primary = Color(0xFFFFB591),
    onPrimary = Color(0xFF542000),
    primaryContainer = Color(0xFF723516),
    onPrimaryContainer = Color(0xFFFFDED0),
    background = Color(0xFF1E1310),
    surface = Color(0xFF1E1310),
    onSurface = Color(0xFFF5E1D8),
    onSurfaceVariant = Color(0xFFDDD0CB),
    surfaceContainerLowest = Color(0xFF2B201E),
    surfaceContainerLow = Color(0xFF231917),
    surfaceContainer = Color(0xFF392A26),
    outline = Color(0xFF9B8379),
    outlineVariant = Color(0xFF58433B),
)

val LocalTolariaColors = staticCompositionLocalOf { TolariaLightExtended }
