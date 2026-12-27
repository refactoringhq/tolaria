package md.tolaria.android.core.storage

import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import md.tolaria.android.model.ManagedLocalVault
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption

@Serializable
data class StarterManifestEntry(
    val path: String,
    val sha256: String,
    val text: String? = null,
    val asset: String? = null,
)

@Serializable
data class StarterManifest(
    val repository: String,
    val revision: String,
    val label: String,
    val files: List<StarterManifestEntry>,
)

@Serializable
private data class StarterPreparationMarker(
    val version: Int = 1,
    val label: String,
    val revision: String,
)

sealed interface StarterInstallOutcome {
    data class Installed(val vault: ManagedLocalVault) : StarterInstallOutcome
    data object SkippedExistingCatalog : StarterInstallOutcome
    data class RecoveryRequired(val reason: String) : StarterInstallOutcome
}

/**
 * Installs the pinned offline Getting Started vault on genuinely fresh devices without sign-in,
 * verifies SHA-256 of every staged file, publishes atomically via directory rename, and recovers
 * interrupted staging/marker writes without ever overwriting user edits or legacy vaults
 * (L01, L02, V02, V03).
 */
class StarterVaultInstaller(
    private val appFilesRoot: File,
    private val catalogStore: VaultCatalogStore,
    private val assetLoader: (String) -> ByteArray,
) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val configDir: File get() = File(appFilesRoot, ".tolaria-mobile-config")
    private val stagingDir: File get() = File(configDir, "starter-vault-staging")
    private val markerFile: File get() = File(configDir, "starter-vault.json")
    private val pendingMarkerFile: File get() = File(configDir, "starter-vault.json.pending")
    private val destinationDir: File get() = File(appFilesRoot, DIRECTORY_NAME)

    fun loadManifest(): StarterManifest {
        val raw = assetLoader("starter-vault/manifest.json").toString(Charsets.UTF_8)
        return json.decodeFromString(raw)
    }

    fun prepareStarterVault(): StarterInstallOutcome {
        return try {
            val manifest = loadManifest()
            val marker = resolvePreparationMarker(manifest)
                ?: return StarterInstallOutcome.SkippedExistingCatalog

            assertNoConflictingVaults()

            if (destinationDir.exists()) {
                if (stagingDir.exists()) {
                    return StarterInstallOutcome.RecoveryRequired("Ambiguous starter staging directory exists alongside installed starter vault")
                }
                val vault = ManagedLocalVault(
                    id = STARTER_VAULT_ID,
                    label = marker.label,
                    directory = DIRECTORY_NAME,
                    alias = "getting-started",
                )
                return StarterInstallOutcome.Installed(vault)
            }

            if (marker.revision != manifest.revision) {
                return StarterInstallOutcome.RecoveryRequired("Bundled starter template revision differs from interrupted preparation")
            }

            publishPreparedDirectory(manifest)
            val vault = ManagedLocalVault(
                id = STARTER_VAULT_ID,
                label = marker.label,
                directory = DIRECTORY_NAME,
                alias = "getting-started",
            )
            StarterInstallOutcome.Installed(vault)
        } catch (e: StarterRecoveryException) {
            StarterInstallOutcome.RecoveryRequired(e.message ?: "starterVaultRecoveryRequired")
        }
    }

    private fun resolvePreparationMarker(manifest: StarterManifest): StarterPreparationMarker? {
        if (markerFile.exists()) {
            return parseMarker(markerFile.readText(Charsets.UTF_8))
        }
        if (pendingMarkerFile.exists()) {
            if (catalogStore.hasPriorCatalog() || hasAnyVaultDirectories() || stagingDir.exists()) {
                throw StarterRecoveryException("Interrupted starter marker conflicts with existing storage")
            }
            val parsed = parseMarker(pendingMarkerFile.readText(Charsets.UTF_8))
            Files.move(pendingMarkerFile.toPath(), markerFile.toPath(), StandardCopyOption.REPLACE_EXISTING)
            return parsed
        }
        if (stagingDir.exists()) {
            throw StarterRecoveryException("Unfinished starter staging directory found without marker")
        }
        if (catalogStore.hasPriorCatalog()) {
            return null
        }
        if (hasAnyVaultDirectories()) {
            throw StarterRecoveryException("Unregistered vault directories exist without a catalog")
        }
        val fresh = StarterPreparationMarker(version = 1, label = manifest.label, revision = manifest.revision)
        validateMarker(fresh)
        configDir.mkdirs()
        SafeAtomicFileStore.writeTextAtomically(pendingMarkerFile, json.encodeToString(fresh))
        val verified = parseMarker(pendingMarkerFile.readText(Charsets.UTF_8))
        Files.move(pendingMarkerFile.toPath(), markerFile.toPath(), StandardCopyOption.REPLACE_EXISTING)
        return verified
    }

    private fun publishPreparedDirectory(manifest: StarterManifest) {
        if (stagingDir.exists()) stagingDir.deleteRecursively()
        stagingDir.mkdirs()
        try {
            val baseNow = System.currentTimeMillis()
            var mdIndex = 0
            manifest.files.forEach { entry ->
                val target = SafeAtomicFileStore.resolveSafeFile(stagingDir, entry.path)
                val bytes = when {
                    entry.text != null -> entry.text.toByteArray(Charsets.UTF_8)
                    entry.asset != null -> assetLoader("starter-vault/${entry.asset}")
                    else -> throw IOException("Starter manifest entry missing content: ${entry.path}")
                }
                val digest = SafeAtomicFileStore.sha256Hex(bytes)
                if (!digest.equals(entry.sha256, ignoreCase = true)) {
                    throw IOException("Checksum mismatch for starter file ${entry.path}")
                }
                SafeAtomicFileStore.writeBytesAtomically(target, bytes)
                // Preserve natural chronological stagger across Today / Yesterday / Earlier this week without modifying file bytes
                if (entry.path.endsWith(".md", ignoreCase = true)) {
                    val i = mdIndex++
                    val staggerMs = when {
                        entry.path.contains("get-familiar", ignoreCase = true) || entry.path.contains("welcome", ignoreCase = true) -> 20 * 60_000L
                        entry.path.equals("tolaria.md", ignoreCase = true) -> 55 * 60_000L
                        i < 4 -> (i + 2) * 55 * 60_000L
                        i < 10 -> 26 * 3_600_000L + (i - 4) * 40 * 60_000L
                        else -> 3 * 86_400_000L + (i - 10) * 90 * 60_000L
                    }
                    target.setLastModified(baseNow - staggerMs)
                }
            }
            destinationDir.parentFile?.mkdirs()
            if (destinationDir.exists()) {
                throw StarterRecoveryException("Destination already exists before publish")
            }
            Files.move(stagingDir.toPath(), destinationDir.toPath(), StandardCopyOption.REPLACE_EXISTING)
        } catch (t: Throwable) {
            stagingDir.deleteRecursively()
            throw t
        }
    }

    private fun hasAnyVaultDirectories(): Boolean =
        listOf("Tolaria Vault", "Local Vaults", "Git Vaults").any { File(appFilesRoot, it).exists() }

    private fun assertNoConflictingVaults() {
        if (File(appFilesRoot, "Tolaria Vault").exists() || File(appFilesRoot, "Git Vaults").exists()) {
            throw StarterRecoveryException("Existing legacy or Git vaults prevent automatic starter installation")
        }
        val localParent = destinationDir.parentFile ?: return
        if (!localParent.exists()) return
        val others = localParent.listFiles()?.filter { it.canonicalPath != destinationDir.canonicalPath }.orEmpty()
        if (others.isNotEmpty()) {
            throw StarterRecoveryException("Unregistered local vault directories exist")
        }
    }

    private fun parseMarker(raw: String): StarterPreparationMarker {
        val parsed = try {
            json.decodeFromString<StarterPreparationMarker>(raw)
        } catch (_: Exception) {
            throw StarterRecoveryException("Corrupt starter preparation marker")
        }
        validateMarker(parsed)
        return parsed
    }

    private fun validateMarker(marker: StarterPreparationMarker) {
        if (marker.version != 1 || marker.label.isBlank() || marker.label.length > 200 || !sha1Regex.matches(marker.revision)) {
            throw StarterRecoveryException("Invalid starter preparation marker")
        }
    }

    private class StarterRecoveryException(message: String) : RuntimeException(message)

    companion object {
        const val STARTER_VAULT_ID = "getting-started"
        const val DIRECTORY_NAME = "Local Vaults/getting-started"
        private val sha1Regex = Regex("^[a-f0-9]{40}$")
    }
}
