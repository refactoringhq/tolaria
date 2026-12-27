package md.tolaria.android.core.storage

import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import md.tolaria.android.model.AllNotesFileVisibility
import md.tolaria.android.model.NoteWidth
import md.tolaria.android.model.PrimaryListTarget
import md.tolaria.android.model.PrimaryNoteListConfig
import md.tolaria.android.model.PropertyDisplayMode
import md.tolaria.android.model.VaultConfig
import java.io.File

/**
 * Reads and writes vault configuration while preserving unknown JSON keys (L19, W11, W37, W38).
 */
object VaultConfigCodec {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = false; prettyPrint = true }

    private fun configFile(vaultRoot: File): File {
        val tolaria = File(vaultRoot, ".tolaria/config.json")
        if (tolaria.exists()) return tolaria
        val legacy = File(vaultRoot, ".laputa/config.json")
        if (legacy.exists()) return legacy
        return tolaria
    }

    fun read(vaultRoot: File): VaultConfig {
        val file = configFile(vaultRoot)
        if (!file.exists()) return VaultConfig()
        return runCatching {
            json.decodeFromString<VaultConfig>(file.readText(Charsets.UTF_8))
        }.getOrDefault(VaultConfig())
    }

    fun write(vaultRoot: File, config: VaultConfig, journal: WriteRecoveryJournal? = null) {
        val file = configFile(vaultRoot)
        val existingObj: Map<String, JsonElement> = if (file.exists()) {
            runCatching { json.parseToJsonElement(file.readText(Charsets.UTF_8)).jsonObject }.getOrDefault(emptyMap())
        } else emptyMap()
        val encodedNew = json.parseToJsonElement(json.encodeToString(config)).jsonObject
        val merged = buildJsonObject {
            for ((k, v) in existingObj) {
                if (k !in setOf("inbox", "allNotes", "defaultNoteWidth", "propertyDisplayModes")) {
                    put(k, v)
                }
            }
            for ((k, v) in encodedNew) {
                put(k, v)
            }
        }
        val text = json.encodeToString(JsonObject.serializer(), merged)
        val relative = file.relativeTo(vaultRoot).path.replace('\\', '/')
        if (journal != null) {
            journal.writeTextDurably(vaultRoot, relative, text)
        } else {
            SafeAtomicFileStore.writeTextAtomically(file, text)
        }
    }

    fun withPrimaryListProperties(
        config: VaultConfig,
        target: PrimaryListTarget,
        properties: List<String>,
        fileVisibility: AllNotesFileVisibility? = null,
    ): VaultConfig {
        val normalized = deduplicateKeys(properties)
        val existing = if (target == PrimaryListTarget.INBOX) config.inbox else config.allNotes
        val nextTarget = PrimaryNoteListConfig(
            noteListProperties = normalized.ifEmpty { null },
            explicitOrganization = existing?.explicitOrganization,
            fileVisibility = if (target == PrimaryListTarget.ALL_NOTES) {
                fileVisibility ?: existing?.fileVisibility
            } else existing?.fileVisibility,
        )
        return when (target) {
            PrimaryListTarget.INBOX -> config.copy(inbox = nextTarget)
            PrimaryListTarget.ALL_NOTES -> config.copy(allNotes = nextTarget)
        }
    }

    fun withPropertyDisplayMode(config: VaultConfig, key: String, mode: PropertyDisplayMode?): VaultConfig {
        val trimmed = key.trim()
        if (trimmed.isEmpty()) return config
        val next = config.propertyDisplayModes.orEmpty().toMutableMap()
        if (mode == null || mode == PropertyDisplayMode.TEXT) {
            next.remove(trimmed)
        } else {
            next[trimmed] = mode.wireName
        }
        return config.copy(propertyDisplayModes = next.ifEmpty { null })
    }

    fun withDefaultNoteWidth(config: VaultConfig, mode: NoteWidth): VaultConfig =
        config.copy(defaultNoteWidth = if (mode == NoteWidth.WIDE) "wide" else "normal")

    private fun deduplicateKeys(keys: List<String>): List<String> {
        val seen = mutableSetOf<String>()
        return keys.map { it.trim() }.filter { it.isNotEmpty() && seen.add(it.lowercase()) }
    }
}
