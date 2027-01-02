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
    val previewLines: Int = 1,
    val editorFont: EditorFontChoice = EditorFontChoice.SYSTEM,
    val editorTextSizeSp: Int = 17,
)

@Serializable
data class LocalAccountDevice(
    val id: String,
    val name: String,
    val icon: String = "Desktop",
    val lastActive: String,
)

@Serializable
data class LocalAccountState(
    val authenticated: Boolean = false,
    val name: String = "Sam Rivera",
    val email: String = "sam@example.com",
    val avatarColor: String = "sky",
    val recoveryKey: String = "RIVER-8LUE",
    val devices: List<LocalAccountDevice> = listOf(
        LocalAccountDevice("mac", "Studio Mac", "Desktop", "Yesterday at 5:48 PM"),
        LocalAccountDevice("ipad", "Travel iPad", "DeviceTablet", "Monday at 11:15 AM"),
    ),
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
