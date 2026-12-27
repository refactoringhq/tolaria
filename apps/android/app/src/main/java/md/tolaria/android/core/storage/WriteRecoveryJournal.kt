package md.tolaria.android.core.storage

import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.util.Base64
import java.util.UUID

@Serializable
enum class JournalOperationKind { WRITE_TEXT, MOVE_ENTRY, DELETE_ENTRY }

@Serializable
data class JournalEntryRecord(
    val id: String,
    val vaultKey: String,
    val kind: JournalOperationKind,
    val relativePath: String,
    val destinationPath: String? = null,
    val priorSha256: String? = null,
    val intendedSha256: String? = null,
    val intendedBytesBase64: String? = null,
    val createdAt: Long = System.currentTimeMillis(),
)

data class RecoveryOutcome(
    val replayedCount: Int = 0,
    val alreadyCompletedCount: Int = 0,
    val conflictPreservedPaths: List<String> = emptyList(),
    val rejectedSymlinkPaths: List<String> = emptyList(),
)

/**
 * Durable outside-the-vault write & entry recovery journal (R06, V11).
 * Journals complete intended bytes + prior SHA-256 keyed by stable home-relative root
 * before performing atomic replacement, move, or delete.
 */
class WriteRecoveryJournal(
    private val appFilesRoot: File,
    private val journalRoot: File = File(appFilesRoot, ".tolaria-mobile-config/TolariaWorkspaceWrites"),
) {
    private val json = Json { ignoreUnknownKeys = true; prettyPrint = false }

    fun vaultKeyFor(vaultRoot: File): String {
        val homeCanonical = appFilesRoot.canonicalPath.trimEnd(File.separatorChar)
        val vaultCanonical = vaultRoot.canonicalPath
        val relative = if (vaultCanonical.startsWith(homeCanonical)) {
            vaultCanonical.removePrefix(homeCanonical).trimStart(File.separatorChar)
        } else {
            vaultCanonical
        }
        return SafeAtomicFileStore.sha256Hex(relative)
    }

    private fun vaultJournalDir(vaultRoot: File): File =
        File(journalRoot, vaultKeyFor(vaultRoot))

    /**
     * Journals and executes a durable text write. Optional [beforeCommitHook] supports fault injection in tests.
     */
    fun writeTextDurably(
        vaultRoot: File,
        relativePath: String,
        content: String,
        beforeCommitHook: (() -> Unit)? = null,
    ) {
        val target = SafeAtomicFileStore.resolveSafeFile(vaultRoot, relativePath)
        val priorDigest = if (target.exists() && target.isFile) {
            SafeAtomicFileStore.sha256Hex(target.readBytes())
        } else null
        val intendedBytes = content.toByteArray(Charsets.UTF_8)
        val intendedDigest = SafeAtomicFileStore.sha256Hex(intendedBytes)

        val record = JournalEntryRecord(
            id = UUID.randomUUID().toString(),
            vaultKey = vaultKeyFor(vaultRoot),
            kind = JournalOperationKind.WRITE_TEXT,
            relativePath = SafeAtomicFileStore.validateRelativePath(relativePath),
            priorSha256 = priorDigest,
            intendedSha256 = intendedDigest,
            intendedBytesBase64 = Base64.getEncoder().encodeToString(intendedBytes),
        )
        val journalFile = persistJournalRecord(vaultRoot, record)
        beforeCommitHook?.invoke()
        SafeAtomicFileStore.writeBytesAtomically(target, intendedBytes)
        journalFile.delete()
    }

    fun moveEntryDurably(
        vaultRoot: File,
        fromRelativePath: String,
        toRelativePath: String,
        beforeCommitHook: (() -> Unit)? = null,
    ) {
        val source = SafeAtomicFileStore.resolveSafeFile(vaultRoot, fromRelativePath)
        val dest = SafeAtomicFileStore.resolveSafeFile(vaultRoot, toRelativePath)
        val priorDigest = if (source.isFile) SafeAtomicFileStore.sha256Hex(source.readBytes()) else null
        val record = JournalEntryRecord(
            id = UUID.randomUUID().toString(),
            vaultKey = vaultKeyFor(vaultRoot),
            kind = JournalOperationKind.MOVE_ENTRY,
            relativePath = SafeAtomicFileStore.validateRelativePath(fromRelativePath),
            destinationPath = SafeAtomicFileStore.validateRelativePath(toRelativePath),
            priorSha256 = priorDigest,
        )
        val journalFile = persistJournalRecord(vaultRoot, record)
        beforeCommitHook?.invoke()
        dest.parentFile?.mkdirs()
        Files.move(source.toPath(), dest.toPath(), StandardCopyOption.REPLACE_EXISTING)
        journalFile.delete()
    }

    fun deleteEntryDurably(
        vaultRoot: File,
        relativePath: String,
        beforeCommitHook: (() -> Unit)? = null,
    ) {
        val target = SafeAtomicFileStore.resolveSafeFile(vaultRoot, relativePath)
        val priorDigest = if (target.isFile) SafeAtomicFileStore.sha256Hex(target.readBytes()) else null
        val record = JournalEntryRecord(
            id = UUID.randomUUID().toString(),
            vaultKey = vaultKeyFor(vaultRoot),
            kind = JournalOperationKind.DELETE_ENTRY,
            relativePath = SafeAtomicFileStore.validateRelativePath(relativePath),
            priorSha256 = priorDigest,
        )
        val journalFile = persistJournalRecord(vaultRoot, record)
        beforeCommitHook?.invoke()
        if (target.isDirectory) target.deleteRecursively() else target.delete()
        journalFile.delete()
    }

    /**
     * Recovers any interrupted writes/moves/deletes before reading, indexing, or syncing (R06, V11).
     */
    fun recover(vaultRoot: File): RecoveryOutcome {
        val dir = vaultJournalDir(vaultRoot)
        if (!dir.exists()) return RecoveryOutcome()
        val files = dir.listFiles { f -> f.isFile && f.name.endsWith(".json") }
            ?.sortedBy { it.name }
            .orEmpty()
        var replayed = 0
        var completed = 0
        val conflicts = mutableListOf<String>()
        val symlinks = mutableListOf<String>()

        for (file in files) {
            val record = runCatching { json.decodeFromString<JournalEntryRecord>(file.readText()) }.getOrNull()
            if (record == null) {
                file.delete()
                continue
            }
            when (record.kind) {
                JournalOperationKind.WRITE_TEXT -> {
                    val result = recoverWriteText(vaultRoot, record)
                    when (result) {
                        SingleRecovery.REPLAYED -> { replayed++; file.delete() }
                        SingleRecovery.ALREADY_COMPLETED -> { completed++; file.delete() }
                        SingleRecovery.CONFLICT_PRESERVED -> { conflicts.add(record.relativePath); file.delete() }
                        SingleRecovery.SYMLINK_REJECTED -> { symlinks.add(record.relativePath); file.delete() }
                    }
                }
                JournalOperationKind.MOVE_ENTRY -> {
                    val result = recoverMove(vaultRoot, record)
                    when (result) {
                        SingleRecovery.REPLAYED -> { replayed++; file.delete() }
                        SingleRecovery.ALREADY_COMPLETED -> { completed++; file.delete() }
                        SingleRecovery.CONFLICT_PRESERVED -> { conflicts.add(record.relativePath); file.delete() }
                        SingleRecovery.SYMLINK_REJECTED -> { symlinks.add(record.relativePath); file.delete() }
                    }
                }
                JournalOperationKind.DELETE_ENTRY -> {
                    val result = recoverDelete(vaultRoot, record)
                    when (result) {
                        SingleRecovery.REPLAYED -> { replayed++; file.delete() }
                        SingleRecovery.ALREADY_COMPLETED -> { completed++; file.delete() }
                        SingleRecovery.CONFLICT_PRESERVED -> { conflicts.add(record.relativePath); file.delete() }
                        SingleRecovery.SYMLINK_REJECTED -> { symlinks.add(record.relativePath); file.delete() }
                    }
                }
            }
        }
        return RecoveryOutcome(
            replayedCount = replayed,
            alreadyCompletedCount = completed,
            conflictPreservedPaths = conflicts,
            rejectedSymlinkPaths = symlinks,
        )
    }

    private enum class SingleRecovery { REPLAYED, ALREADY_COMPLETED, CONFLICT_PRESERVED, SYMLINK_REJECTED }

    private fun recoverWriteText(vaultRoot: File, record: JournalEntryRecord): SingleRecovery {
        val target = try {
            SafeAtomicFileStore.resolveSafeFile(vaultRoot, record.relativePath)
        } catch (_: SecurityException) {
            return SingleRecovery.SYMLINK_REJECTED
        }
        val intendedBytes = Base64.getDecoder().decode(record.intendedBytesBase64 ?: return SingleRecovery.ALREADY_COMPLETED)
        val intendedDigest = record.intendedSha256 ?: SafeAtomicFileStore.sha256Hex(intendedBytes)

        if (!target.exists()) {
            if (record.priorSha256 == null) {
                SafeAtomicFileStore.writeBytesAtomically(target, intendedBytes)
                return SingleRecovery.REPLAYED
            }
            // Target disappeared externally after a prior version existed; preserve intended copy safely.
            val conflictFile = conflictCopyFile(vaultRoot, record.relativePath)
            SafeAtomicFileStore.writeBytesAtomically(conflictFile, intendedBytes)
            return SingleRecovery.CONFLICT_PRESERVED
        }

        val currentDigest = SafeAtomicFileStore.sha256Hex(target.readBytes())
        if (currentDigest == intendedDigest) {
            return SingleRecovery.ALREADY_COMPLETED
        }
        if (record.priorSha256 != null && currentDigest == record.priorSha256) {
            SafeAtomicFileStore.writeBytesAtomically(target, intendedBytes)
            return SingleRecovery.REPLAYED
        }
        // External write changed bytes since journal creation: preserve both versions without loss.
        val conflictFile = conflictCopyFile(vaultRoot, record.relativePath)
        SafeAtomicFileStore.writeBytesAtomically(conflictFile, intendedBytes)
        return SingleRecovery.CONFLICT_PRESERVED
    }

    private fun recoverMove(vaultRoot: File, record: JournalEntryRecord): SingleRecovery {
        val destRel = record.destinationPath ?: return SingleRecovery.ALREADY_COMPLETED
        val source = try {
            SafeAtomicFileStore.resolveSafeFile(vaultRoot, record.relativePath)
        } catch (_: SecurityException) {
            return SingleRecovery.SYMLINK_REJECTED
        }
        val dest = try {
            SafeAtomicFileStore.resolveSafeFile(vaultRoot, destRel)
        } catch (_: SecurityException) {
            return SingleRecovery.SYMLINK_REJECTED
        }
        if (!source.exists() && dest.exists()) return SingleRecovery.ALREADY_COMPLETED
        if (source.exists() && !dest.exists()) {
            val matchesPrior = record.priorSha256 == null || !source.isFile ||
                SafeAtomicFileStore.sha256Hex(source.readBytes()) == record.priorSha256
            if (matchesPrior) {
                dest.parentFile?.mkdirs()
                Files.move(source.toPath(), dest.toPath(), StandardCopyOption.REPLACE_EXISTING)
                return SingleRecovery.REPLAYED
            }
            return SingleRecovery.CONFLICT_PRESERVED
        }
        return SingleRecovery.CONFLICT_PRESERVED
    }

    private fun recoverDelete(vaultRoot: File, record: JournalEntryRecord): SingleRecovery {
        val target = try {
            SafeAtomicFileStore.resolveSafeFile(vaultRoot, record.relativePath)
        } catch (_: SecurityException) {
            return SingleRecovery.SYMLINK_REJECTED
        }
        if (!target.exists()) return SingleRecovery.ALREADY_COMPLETED
        val matchesPrior = record.priorSha256 == null || !target.isFile ||
            SafeAtomicFileStore.sha256Hex(target.readBytes()) == record.priorSha256
        if (matchesPrior) {
            if (target.isDirectory) target.deleteRecursively() else target.delete()
            return SingleRecovery.REPLAYED
        }
        return SingleRecovery.CONFLICT_PRESERVED
    }

    private fun conflictCopyFile(vaultRoot: File, relativePath: String): File {
        val extIdx = relativePath.lastIndexOf('.')
        val stem = if (extIdx > relativePath.lastIndexOf('/')) relativePath.substring(0, extIdx) else relativePath
        val ext = if (extIdx > relativePath.lastIndexOf('/')) relativePath.substring(extIdx) else ""
        var counter = 1
        while (true) {
            val suffix = if (counter == 1) " (recovered)" else " (recovered $counter)"
            val candidate = SafeAtomicFileStore.resolveSafeFile(vaultRoot, "$stem$suffix$ext")
            if (!candidate.exists()) return candidate
            counter++
        }
    }

    private fun persistJournalRecord(vaultRoot: File, record: JournalEntryRecord): File {
        val dir = vaultJournalDir(vaultRoot)
        if (!dir.exists() && !dir.mkdirs() && !dir.exists()) {
            throw IOException("Failed to create write journal directory")
        }
        val file = File(dir, "${record.createdAt}-${record.id}.json")
        SafeAtomicFileStore.writeTextAtomically(file, json.encodeToString(record))
        return file
    }
}
