package md.tolaria.android.model

import kotlinx.serialization.Serializable

@Serializable
enum class ThemeMode { SYSTEM, LIGHT, DARK }

@Serializable
enum class ColorPalettePreset { TOLARIA, DYNAMIC, JADE, IRIS, CLAY }

@Serializable
enum class EditorFontChoice { SYSTEM, SERIF }

@Serializable
enum class ReleaseChannel { STABLE, ALPHA }

@Serializable
data class AppSettings(
    val autoGit: Boolean = false,
    val analytics: Boolean = false,
    val crashReporting: Boolean = false,
    val theme: ThemeMode = ThemeMode.SYSTEM,
    val palette: ColorPalettePreset = ColorPalettePreset.TOLARIA,
    val uiScale: Double = 1.2,
    val updateChannel: ReleaseChannel = ReleaseChannel.STABLE,
    val showThumbnails: Boolean = true,
    val previewLines: Int = 2,
    val editorFont: EditorFontChoice = EditorFontChoice.SYSTEM,
    val editorTextSizeSp: Int = 17,
)

data class UpdateDiagnostics(
    val versionName: String,
    val versionCode: Int,
    val runningChannel: ReleaseChannel,
    val selectedChannel: ReleaseChannel,
    val distribution: String,
    val lastCheckedAt: Long? = null,
    val statusMessage: String = "Up to date on installed build",
    val eligibleUpdateVersion: String? = null,
    val isOffline: Boolean = false,
    val hasFailedCheck: Boolean = false,
)
