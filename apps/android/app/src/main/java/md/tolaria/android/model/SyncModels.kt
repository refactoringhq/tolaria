package md.tolaria.android.model

import kotlinx.serialization.Serializable

@Serializable
data class ManagedGitVault(
    val id: String,
    val label: String,
    val repositoryUrl: String,
    val alias: String? = null,
)

@Serializable
data class ManagedLocalVault(
    val id: String,
    val label: String,
    val directory: String,
    val alias: String? = null,
)

@Serializable
data class ManagedVaultCatalog(
    val vaults: List<ManagedGitVault> = emptyList(),
    val activeId: String? = null,
    val localVaults: List<ManagedLocalVault> = emptyList(),
    val activeLocalId: String? = null,
) {
    fun allEntries(): List<VaultSummary> =
        localVaults.map {
            VaultSummary(
                id = it.id,
                label = it.label,
                alias = it.alias,
                isGit = false,
                location = it.directory,
                isActive = it.id == activeLocalId,
            )
        } + vaults.map {
            VaultSummary(
                id = it.id,
                label = it.label,
                alias = it.alias,
                isGit = true,
                location = it.repositoryUrl,
                isActive = it.id == activeId,
            )
        }

    fun activeSummary(): VaultSummary? = allEntries().firstOrNull { it.isActive }
}

data class VaultSummary(
    val id: String,
    val label: String,
    val alias: String? = null,
    val isGit: Boolean,
    val location: String,
    val isActive: Boolean,
)

@Serializable
enum class VaultSyncState {
    LOCAL, PENDING, COMMITTED, SYNCED, DIVERGED, FAILED, SAVE_FAILED
}

@Serializable
enum class SyncPhase {
    CHECKPOINT, FETCH, CHECKOUT, PUSH, CLONE
}

@Serializable
enum class SyncFailureKind {
    RETRY, AUTHENTICATION, CONFLICT, LOCAL
}

@Serializable
data class VaultSyncRecord(
    val status: VaultSyncState = VaultSyncState.PENDING,
    val lastSuccessAt: Long? = null,
    val lastFailureAt: Long? = null,
    val lastCommitId: String? = null,
    val phase: SyncPhase? = null,
    val error: SyncFailureKind? = null,
    val pendingPaths: Map<String, Long> = emptyMap(),
    val nextRevision: Long = 0L,
)

@Serializable
data class GitHubSession(
    val accessToken: String,
    val refreshToken: String? = null,
    val expiresAt: Long? = null,
    val login: String,
    val userId: Long,
    val provider: String = "github-app",
)

@Serializable
data class GitHubDeviceCode(
    val deviceCode: String,
    val userCode: String,
    val verificationUri: String,
    val expiresIn: Int,
    val interval: Int,
)

@Serializable
data class GitHubRepository(
    val id: Long,
    val fullName: String,
    val cloneUrl: String,
    val isPrivate: Boolean,
)

enum class ConflictChoice { LOCAL, REMOTE, BOTH }

data class SyncConflictFile(
    val path: String,
    val localPreview: String?,
    val remotePreview: String?,
    val isBinary: Boolean = false,
    val localDeleted: Boolean = false,
    val remoteDeleted: Boolean = false,
)

data class GitConflictReview(
    val branch: String,
    val localOid: String,
    val remoteOid: String,
    val baseOid: String,
    val files: List<SyncConflictFile>,
)

data class VaultRemovalImpact(
    val vault: VaultSummary,
    val ownsCopyOnDisk: Boolean,
    val uncommittedCount: Int,
    val unpushedCount: Int,
    val localOnlyWork: Boolean,
    val statusUncertain: Boolean,
)
