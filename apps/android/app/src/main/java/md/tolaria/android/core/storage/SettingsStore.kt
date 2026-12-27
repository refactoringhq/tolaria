package md.tolaria.android.core.storage

import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import md.tolaria.android.model.AppSettings
import md.tolaria.android.model.ColorPalettePreset
import md.tolaria.android.model.EditorFontChoice
import md.tolaria.android.model.ReleaseChannel
import md.tolaria.android.model.ThemeMode
import java.io.File

/**
 * Persists installation preferences outside vaults in `.tolaria-mobile-config/settings.json`
 * with `.pending`/`.backup` atomic recovery and legacy `uiScale` compatibility (V28, V29, V31).
 */
class SettingsStore(private val appFilesRoot: File) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val configDir: File get() = File(appFilesRoot, ".tolaria-mobile-config")
    private val primaryFile: File get() = File(configDir, "settings.json")
    private val pendingFile: File get() = File(configDir, "settings.json.pending")
    private val backupFile: File get() = File(configDir, "settings.json.backup")

    @Synchronized
    fun read(): AppSettings = try {
        SafeAtomicFileStore.readRecoverableJson(
            primary = primaryFile,
            pending = pendingFile,
            backup = backupFile,
            parser = ::parse,
            emptyDefault = { AppSettings() },
        )
    } catch (_: Throwable) {
        // Damaged settings must never turn on automation or telemetry (V28).
        AppSettings()
    }

    @Synchronized
    fun write(settings: AppSettings) {
        val normalized = settings.copy(
            uiScale = FIXED_UI_SCALE,
            previewLines = settings.previewLines.coerceIn(1, 3),
            editorTextSizeSp = settings.editorTextSizeSp.coerceIn(14, 24),
        )
        val serialized = json.encodeToString(normalized)
        SafeAtomicFileStore.writeRecoverableJson(
            primary = primaryFile,
            pending = pendingFile,
            backup = backupFile,
            serialized = serialized,
            validator = ::parse,
        )
    }

    fun parse(raw: String): AppSettings {
        val obj: JsonObject = json.parseToJsonElement(raw).jsonObject
        val legacyScale = obj["uiScale"]?.jsonPrimitive?.doubleOrNull
        if (legacyScale != null && legacyScale !in setOf(1.0, 1.1, 1.2)) {
            throw IllegalArgumentException("invalidSettings")
        }
        val autoGit = obj["autoGit"]?.jsonPrimitive?.booleanOrNull ?: false
        val analytics = obj["analytics"]?.jsonPrimitive?.booleanOrNull ?: false
        val crashReporting = obj["crashReporting"]?.jsonPrimitive?.booleanOrNull ?: false
        val theme = when (obj["theme"]?.jsonPrimitive?.content?.lowercase()) {
            "light" -> ThemeMode.LIGHT
            "dark" -> ThemeMode.DARK
            "system", null -> ThemeMode.SYSTEM
            else -> throw IllegalArgumentException("invalidSettings")
        }
        val updateChannel = when (obj["updateChannel"]?.jsonPrimitive?.content?.lowercase()) {
            "alpha" -> ReleaseChannel.ALPHA
            "stable", null -> ReleaseChannel.STABLE
            else -> throw IllegalArgumentException("invalidSettings")
        }
        val palette = when (obj["palette"]?.jsonPrimitive?.content?.uppercase()) {
            "DYNAMIC" -> ColorPalettePreset.DYNAMIC
            "JADE" -> ColorPalettePreset.JADE
            "IRIS" -> ColorPalettePreset.IRIS
            "CLAY" -> ColorPalettePreset.CLAY
            else -> ColorPalettePreset.TOLARIA
        }
        val editorFont = when (obj["editorFont"]?.jsonPrimitive?.content?.uppercase()) {
            "SERIF" -> EditorFontChoice.SERIF
            else -> EditorFontChoice.SYSTEM
        }
        val showThumbnails = obj["showThumbnails"]?.jsonPrimitive?.booleanOrNull ?: true
        val previewLines = (obj["previewLines"]?.jsonPrimitive?.intOrNull ?: 2).coerceIn(1, 3)
        val editorTextSizeSp = (obj["editorTextSizeSp"]?.jsonPrimitive?.intOrNull ?: 17).coerceIn(14, 24)

        return AppSettings(
            autoGit = autoGit,
            analytics = analytics,
            crashReporting = crashReporting,
            theme = theme,
            palette = palette,
            uiScale = FIXED_UI_SCALE,
            updateChannel = updateChannel,
            showThumbnails = showThumbnails,
            previewLines = previewLines,
            editorFont = editorFont,
            editorTextSizeSp = editorTextSizeSp,
        )
    }

    companion object {
        const val FIXED_UI_SCALE = 1.2
    }
}
