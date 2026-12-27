package md.tolaria.android.core.storage

import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import md.tolaria.android.model.ManagedGitVault
import md.tolaria.android.model.ManagedLocalVault
import md.tolaria.android.model.ManagedVaultCatalog
import md.tolaria.android.model.VaultRemovalImpact
import md.tolaria.android.model.VaultSummary
import java.io.File

/**
 * Manages `Documents/.tolaria-mobile-config/git-vaults.json` with `.pending` and `.backup`
 * atomic recovery, single-active-vault invariant, alias validation, and removal impact checks
 * (V04, V06, V07, V08).
 */
class VaultCatalogStore(private val appFilesRoot: File) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val configDir: File get() = File(appFilesRoot, ".tolaria-mobile-config")
    private val primaryFile: File get() = File(configDir, "git-vaults.json")
    private val pendingFile: File get() = File(configDir, "git-vaults.json.pending")
    private val backupFile: File get() = File(configDir, "git-vaults.json.backup")

    fun hasPriorCatalog(): Boolean =
        primaryFile.exists() || pendingFile.exists() || backupFile.exists()

    fun read(): ManagedVaultCatalog = SafeAtomicFileStore.readRecoverableJson(
        primary = primaryFile,
        pending = pendingFile,
        backup = backupFile,
        parser = ::parseAndValidate,
        emptyDefault = { ManagedVaultCatalog() },
    )

    fun write(catalog: ManagedVaultCatalog) {
        val normalized = validateCatalog(catalog)
        val serialized = json.encodeToString(normalized)
        SafeAtomicFileStore.writeRecoverableJson(
            primary = primaryFile,
            pending = pendingFile,
            backup = backupFile,
            serialized = serialized,
            validator = ::parseAndValidate,
        )
    }

    fun parseAndValidate(raw: String): ManagedVaultCatalog {
        val parsed = try {
            json.decodeFromString<ManagedVaultCatalog>(raw)
        } catch (_: Exception) {
            throw IllegalArgumentException("vaultCatalogInvalid")
        }
        return validateCatalog(parsed)
    }

    fun validateCatalog(catalog: ManagedVaultCatalog): ManagedVaultCatalog {
        if (catalog.activeId != null && catalog.activeLocalId != null) {
            throw IllegalArgumentException("multipleActiveVaults")
        }
        val seenIds = mutableSetOf<String>()
        for (gitVault in catalog.vaults) {
            require(isValidVaultId(gitVault.id)) { "vaultCatalogInvalid" }
            require(gitVault.label.isNotBlank()) { "vaultCatalogInvalid" }
            require(isValidGitHubRepositoryUrl(gitVault.repositoryUrl)) { "vaultCatalogInvalid" }
            gitVault.alias?.let { require(isValidAlias(it)) { "vaultCatalogInvalid" } }
            require(seenIds.add(gitVault.id)) { "duplicate" }
        }
        for (localVault in catalog.localVaults) {
            require(isValidVaultId(localVault.id)) { "vaultCatalogInvalid" }
            require(localVault.label.isNotBlank()) { "vaultCatalogInvalid" }
            require(isManagedLocalDirectory(localVault.directory)) { "vaultCatalogInvalid" }
            localVault.alias?.let { require(isValidAlias(it)) { "vaultCatalogInvalid" } }
            require(seenIds.add(localVault.id)) { "duplicate" }
        }
        val resolvedActiveGit = catalog.vaults.firstOrNull { it.id == catalog.activeId }?.id
        val resolvedActiveLocal = catalog.localVaults.firstOrNull { it.id == catalog.activeLocalId }?.id
        return catalog.copy(activeId = resolvedActiveGit, activeLocalId = resolvedActiveLocal)
    }

    fun vaultDirectory(vault: VaultSummary): File =
        if (vault.isGit) File(appFilesRoot, "Git Vaults/${vault.id}")
        else File(appFilesRoot, vault.location)

    fun registerLocalVault(vault: ManagedLocalVault, activate: Boolean = true): ManagedVaultCatalog {
        val current = read()
        val updatedLocals = current.localVaults.filterNot { it.id == vault.id } + vault
        val next = current.copy(
            localVaults = updatedLocals,
            activeId = if (activate) null else current.activeId,
            activeLocalId = if (activate) vault.id else current.activeLocalId,
        )
        write(next)
        return next
    }

    fun registerGitVault(vault: ManagedGitVault, activate: Boolean = true): ManagedVaultCatalog {
        val current = read()
        val updatedGit = current.vaults.filterNot { it.id == vault.id } + vault
        val next = current.copy(
            vaults = updatedGit,
            activeId = if (activate) vault.id else current.activeId,
            activeLocalId = if (activate) null else current.activeLocalId,
        )
        write(next)
        return next
    }

    fun setActiveVault(vaultId: String): ManagedVaultCatalog {
        val current = read()
        val isGit = current.vaults.any { it.id == vaultId }
        val isLocal = current.localVaults.any { it.id == vaultId }
        require(isGit || isLocal) { "Vault not found: $vaultId" }
        val next = current.copy(
            activeId = if (isGit) vaultId else null,
            activeLocalId = if (isLocal) vaultId else null,
        )
        write(next)
        return next
    }

    fun renameVault(vaultId: String, newLabel: String, newAlias: String? = null): ManagedVaultCatalog {
        val trimmedLabel = newLabel.trim()
        require(trimmedLabel.isNotEmpty() && !trimmedLabel.contains('/')) { "Invalid vault label" }
        val cleanAlias = newAlias?.trim()?.ifEmpty { null }
        if (cleanAlias != null) require(isValidAlias(cleanAlias)) { "Invalid vault alias" }

        val current = read()
        val next = current.copy(
            vaults = current.vaults.map {
                if (it.id == vaultId) it.copy(label = trimmedLabel, alias = cleanAlias ?: it.alias) else it
            },
            localVaults = current.localVaults.map {
                if (it.id == vaultId) it.copy(label = trimmedLabel, alias = cleanAlias ?: it.alias) else it
            },
        )
        write(next)
        return next
    }

    fun updateVaultAlias(vaultId: String, alias: String?): ManagedVaultCatalog {
        val clean = alias?.trim()?.lowercase()?.ifEmpty { null }
        if (clean != null) require(isValidAlias(clean)) { "Invalid vault alias" }
        val current = read()
        val next = current.copy(
            vaults = current.vaults.map { if (it.id == vaultId) it.copy(alias = clean) else it },
            localVaults = current.localVaults.map { if (it.id == vaultId) it.copy(alias = clean) else it },
        )
        write(next)
        return next
    }

    fun assessRemovalImpact(
        vault: VaultSummary,
        uncommittedCount: Int = 0,
        unpushedCount: Int = 0,
        statusUncertain: Boolean = false,
    ): VaultRemovalImpact {
        val dir = vaultDirectory(vault)
        val ownsCopy = isOwnedAppDirectory(dir)
        val localOnly = !vault.isGit && dir.exists()
        return VaultRemovalImpact(
            vault = vault,
            ownsCopyOnDisk = ownsCopy,
            uncommittedCount = uncommittedCount,
            unpushedCount = unpushedCount,
            localOnlyWork = localOnly,
            statusUncertain = statusUncertain,
        )
    }

    /**
     * Removes vault listing from catalog. Only deletes on-disk files when [deleteLocalCopy] is true
     * AND the directory is confirmed to be an app-owned managed copy (V08).
     */
    fun removeVault(vaultId: String, deleteLocalCopy: Boolean): ManagedVaultCatalog {
        val current = read()
        val entry = current.allEntries().firstOrNull { it.id == vaultId } ?: return current
        val nextGit = current.vaults.filterNot { it.id == vaultId }
        val nextLocal = current.localVaults.filterNot { it.id == vaultId }
        val nextActiveId = when {
            current.activeId == vaultId -> nextGit.firstOrNull()?.id
            else -> current.activeId
        }
        val nextActiveLocalId = when {
            nextActiveId != null -> null
            current.activeLocalId == vaultId -> nextLocal.firstOrNull()?.id
            else -> current.activeLocalId
        }
        val next = current.copy(
            vaults = nextGit,
            localVaults = nextLocal,
            activeId = nextActiveId,
            activeLocalId = nextActiveLocalId,
        )
        write(next)
        if (deleteLocalCopy) {
            val dir = vaultDirectory(entry)
            if (isOwnedAppDirectory(dir) && dir.exists()) {
                dir.deleteRecursively()
            }
        }
        return next
    }

    fun isOwnedAppDirectory(dir: File): Boolean {
        val canonical = dir.canonicalPath
        val ownedRoots = listOf(
            File(appFilesRoot, "Local Vaults").canonicalPath + File.separator,
            File(appFilesRoot, "Git Vaults").canonicalPath + File.separator,
            File(appFilesRoot, "Tolaria Vault").canonicalPath,
        )
        return ownedRoots.any { root -> canonical == root || canonical.startsWith(root) }
    }

    companion object {
        private val vaultIdRegex = Regex("^[a-z0-9-]{1,80}$")
        private val localDirRegex = Regex("^Local Vaults/[a-z0-9-]{1,80}$")
        private val aliasRegex = Regex("^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$")
        private val githubHttpsRegex = Regex("^https://github\\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+(?:\\.git)?$")

        fun isValidVaultId(id: String): Boolean = vaultIdRegex.matches(id)

        fun isManagedLocalDirectory(dir: String): Boolean =
            dir == "Tolaria Vault" || localDirRegex.matches(dir)

        fun isValidAlias(alias: String): Boolean = aliasRegex.matches(alias.lowercase())

        fun slugifyAlias(input: String): String =
            input.trim().lowercase()
                .replace(Regex("[^a-z0-9]+"), "-")
                .trim('-')
                .take(64)

        fun isValidGitHubRepositoryUrl(raw: String): Boolean {
            val trimmed = raw.trim()
            if (trimmed.contains('@') || trimmed.contains('?') || trimmed.contains('#')) return false
            return githubHttpsRegex.matches(trimmed)
        }

        /**
         * Normalizes user-entered GitHub URLs or `owner/repo` shorthand into a canonical
         * `https://github.com/owner/repo.git` HTTPS URL, while rejecting embedded credentials,
         * query strings, fragments, or non-GitHub hosts.
         */
        fun normalizeGitHubRepositoryUrl(raw: String): String? {
            val trimmed = raw.trim()
            if (trimmed.isEmpty() || trimmed.contains('@') || trimmed.contains('?') || trimmed.contains('#') || trimmed.contains(' ')) {
                return null
            }
            val withoutScheme = when {
                trimmed.startsWith("https://", ignoreCase = true) -> trimmed.substring(8)
                trimmed.startsWith("http://", ignoreCase = true) -> trimmed.substring(7)
                trimmed.contains("://") -> return null
                else -> trimmed
            }
            val pathPart = when {
                withoutScheme.startsWith("github.com/", ignoreCase = true) -> withoutScheme.substring("github.com/".length)
                withoutScheme.startsWith("www.github.com/", ignoreCase = true) -> withoutScheme.substring("www.github.com/".length)
                withoutScheme.contains('.') -> return null
                else -> withoutScheme
            }.trimEnd('/')

            val match = Regex("^([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)$").matchEntire(pathPart) ?: return null
            val owner = match.groupValues[1]
            val repo = match.groupValues[2].removeSuffix(".git")
            if (owner.isEmpty() || repo.isEmpty()) return null
            return "https://github.com/$owner/$repo.git"
        }
    }
}
