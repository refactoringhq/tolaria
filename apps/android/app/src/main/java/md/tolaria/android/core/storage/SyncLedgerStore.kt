package md.tolaria.android.core.storage

import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import md.tolaria.android.model.SyncFailureKind
import md.tolaria.android.model.SyncPhase
import md.tolaria.android.model.VaultSyncRecord
import md.tolaria.android.model.VaultSyncState
import java.io.File

/**
 * Per-vault sync history and revisioned pending note markers persisted outside vaults
 * in `.tolaria-mobile-config/sync-history.json` (V22, L23, ADR 0271).
 */
class SyncLedgerStore(private val appFilesRoot: File) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val configDir: File get() = File(appFilesRoot, ".tolaria-mobile-config")
    private val primaryFile: File get() = File(configDir, "sync-history.json")
    private val pendingFile: File get() = File(configDir, "sync-history.json.pending")
    private val backupFile: File get() = File(configDir, "sync-history.json.backup")

    @Volatile
    private var records: Map<String, VaultSyncRecord> = emptyMap()

    @Volatile
    var historyUnavailable: Boolean = false
        private set

    fun load(): Map<String, VaultSyncRecord> {
        return try {
            val loaded = SafeAtomicFileStore.readRecoverableJson(
                primary = primaryFile,
                pending = pendingFile,
                backup = backupFile,
                parser = ::parse,
                emptyDefault = { emptyMap() },
            )
            // Interrupted in-flight operations become pending on relaunch (V22).
            val recovered = loaded.mapValues { (_, rec) ->
                if (rec.phase != null) rec.copy(phase = null, status = VaultSyncState.PENDING) else rec
            }
            records = recovered
            historyUnavailable = false
            recovered
        } catch (_: Throwable) {
            historyUnavailable = true
            records
        }
    }

    fun get(vaultId: String): VaultSyncRecord = records[vaultId] ?: VaultSyncRecord()

    fun markPathsPending(vaultId: String, paths: Collection<String>): VaultSyncRecord {
        val current = get(vaultId)
        var rev = current.nextRevision
        val updatedPaths = current.pendingPaths.toMutableMap()
        for (raw in paths) {
            val normalized = raw.replace('\\', '/').trim('/')
            if (normalized.isNotEmpty()) {
                rev += 1
                updatedPaths[normalized] = rev
            }
        }
        val next = current.copy(
            status = if (current.status == VaultSyncState.DIVERGED) VaultSyncState.DIVERGED else VaultSyncState.PENDING,
            pendingPaths = updatedPaths,
            nextRevision = rev,
        )
        saveRecord(vaultId, next)
        return next
    }

    /**
     * Acknowledges only revisions captured before sync began; newer edits to the same path remain pending (V22).
     */
    fun acknowledgeSynced(
        vaultId: String,
        capturedRevisions: Map<String, Long>,
        commitId: String? = null,
        nowMs: Long = System.currentTimeMillis(),
    ): VaultSyncRecord {
        val current = get(vaultId)
        val remaining = current.pendingPaths.filter { (path, rev) ->
            val captured = capturedRevisions[path]
            captured == null || rev > captured
        }
        val next = current.copy(
            status = if (remaining.isEmpty()) VaultSyncState.SYNCED else VaultSyncState.PENDING,
            lastSuccessAt = nowMs,
            lastCommitId = commitId ?: current.lastCommitId,
            phase = null,
            error = null,
            pendingPaths = remaining,
        )
        saveRecord(vaultId, next)
        return next
    }

    fun updatePhase(vaultId: String, phase: SyncPhase?): VaultSyncRecord {
        val next = get(vaultId).copy(phase = phase)
        saveRecord(vaultId, next)
        return next
    }

    fun markFailed(
        vaultId: String,
        error: SyncFailureKind,
        status: VaultSyncState = if (error == SyncFailureKind.CONFLICT) VaultSyncState.DIVERGED else VaultSyncState.FAILED,
        nowMs: Long = System.currentTimeMillis(),
    ): VaultSyncRecord {
        val next = get(vaultId).copy(
            status = status,
            lastFailureAt = nowMs,
            phase = null,
            error = error,
        )
        saveRecord(vaultId, next)
        return next
    }

    fun markLocalCommitted(vaultId: String, commitId: String): VaultSyncRecord {
        val next = get(vaultId).copy(
            status = VaultSyncState.COMMITTED,
            lastCommitId = commitId,
            phase = null,
            error = null,
        )
        saveRecord(vaultId, next)
        return next
    }

    fun saveRecord(vaultId: String, record: VaultSyncRecord) {
        records = records + (vaultId to record)
        runCatching {
            val serialized = json.encodeToString(records)
            SafeAtomicFileStore.writeRecoverableJson(
                primary = primaryFile,
                pending = pendingFile,
                backup = backupFile,
                serialized = serialized,
                validator = ::parse,
            )
            historyUnavailable = false
        }.onFailure {
            historyUnavailable = true
        }
    }

    private fun parse(raw: String): Map<String, VaultSyncRecord> {
        val decoded = json.decodeFromString<Map<String, VaultSyncRecord>>(raw)
        for ((id, rec) in decoded) {
            require(VaultCatalogStore.isValidVaultId(id)) { "syncLedgerInvalid" }
            rec.lastCommitId?.let { commit ->
                require(Regex("^[a-f0-9]{7,40}$").matches(commit)) { "syncLedgerInvalid" }
            }
        }
        return decoded
    }
}
