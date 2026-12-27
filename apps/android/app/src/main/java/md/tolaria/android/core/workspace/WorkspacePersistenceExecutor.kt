package md.tolaria.android.core.workspace

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import md.tolaria.android.core.markdown.FrontmatterParser
import md.tolaria.android.core.storage.SafeAtomicFileStore
import md.tolaria.android.core.storage.SyncLedgerStore
import md.tolaria.android.core.storage.VaultConfigCodec
import md.tolaria.android.core.storage.WriteRecoveryJournal
import md.tolaria.android.model.WorkspaceEdit
import md.tolaria.android.model.WorkspaceWrite
import java.io.File
import java.util.concurrent.ConcurrentHashMap

data class UndoHistoryEntry(
    val forward: WorkspaceEdit,
    val inverse: WorkspaceEdit,
    val description: String,
)

/**
 * 100-entry Workspace Undo/Redo history independent of navigation history and text undo (L41, R07).
 */
class WorkspaceUndoHistory(private val maxSize: Int = 100) {
    private val undoStack = ArrayDeque<UndoHistoryEntry>()
    private val redoStack = ArrayDeque<UndoHistoryEntry>()

    val canUndo: Boolean get() = undoStack.isNotEmpty()
    val canRedo: Boolean get() = redoStack.isNotEmpty()

    fun push(forward: WorkspaceEdit, inverse: WorkspaceEdit, description: String = "") {
        // Hydration and restoration never add history entries (L41, R07).
        if (forward is WorkspaceEdit.HydrateNoteContent || forward is WorkspaceEdit.HydrateTextFileContent) return
        undoStack.addLast(UndoHistoryEntry(forward, inverse, description))
        while (undoStack.size > maxSize) undoStack.removeFirst()
        redoStack.clear()
    }

    fun popUndo(): UndoHistoryEntry? {
        val entry = undoStack.removeLastOrNull() ?: return null
        redoStack.addLast(entry)
        return entry
    }

    fun popRedo(): UndoHistoryEntry? {
        val entry = redoStack.removeLastOrNull() ?: return null
        undoStack.addLast(entry)
        return entry
    }

    fun clear() {
        undoStack.clear()
        redoStack.clear()
    }
}

/**
 * Tracks a freshly created empty note so leaving it untouched discards only that pristine candidate (L33, E04).
 */
class PristineDraftGuard {
    private var candidateNoteId: String? = null
    private var initialRawContent: String? = null

    fun markCreated(noteId: String, initialContent: String) {
        if (isBlankOrBareH1(initialContent)) {
            candidateNoteId = noteId
            initialRawContent = initialContent
        } else {
            clear()
        }
    }

    fun shouldDiscardOnLeave(noteId: String, currentContent: String?): Boolean {
        if (candidateNoteId == null || candidateNoteId != noteId) return false
        val text = currentContent ?: return false
        return text == initialRawContent && isBlankOrBareH1(text)
    }

    fun onUserEdited(noteId: String, currentContent: String) {
        if (candidateNoteId == noteId && currentContent != initialRawContent && !isBlankOrBareH1(currentContent)) {
            clear()
        }
    }

    fun clear() {
        candidateNoteId = null
        initialRawContent = null
    }

    private fun isBlankOrBareH1(raw: String): Boolean {
        val body = FrontmatterParser.parse(raw).body.trim()
        return body.isEmpty() || body == "#" || body == "# "
    }
}

/**
 * Coordinates filesystem writes per canonical vault root with deterministic path locking,
 * durable write journaling, and revisioned pending-path tracking (R05, R06, V12, V22).
 */
class WorkspacePersistenceExecutor(
    private val recoveryJournal: WriteRecoveryJournal,
    private val syncLedger: SyncLedgerStore,
) {
    private val vaultMutexes = ConcurrentHashMap<String, Mutex>()

    private fun mutexFor(vaultRoot: File): Mutex =
        vaultMutexes.computeIfAbsent(vaultRoot.canonicalPath) { Mutex() }

    suspend fun executeWrites(
        vaultId: String,
        vaultRoot: File,
        writes: List<WorkspaceWrite>,
    ): List<String> {
        if (writes.isEmpty()) return emptyList()
        val affectedPaths = linkedSetOf<String>()
        mutexFor(vaultRoot).withLock {
            for (write in writes) {
                when (write) {
                    is WorkspaceWrite.CreateNote -> {
                        recoveryJournal.writeTextDurably(vaultRoot, write.path, write.content)
                        affectedPaths.add(write.path)
                    }
                    is WorkspaceWrite.SaveNote -> {
                        recoveryJournal.writeTextDurably(vaultRoot, write.path, write.content)
                        affectedPaths.add(write.path)
                    }
                    is WorkspaceWrite.DeleteNote -> {
                        recoveryJournal.deleteEntryDurably(vaultRoot, write.path)
                        affectedPaths.add(write.path)
                    }
                    is WorkspaceWrite.MoveNote -> {
                        recoveryJournal.moveEntryDurably(vaultRoot, write.path, write.toPath)
                        affectedPaths.add(write.path)
                        affectedPaths.add(write.toPath)
                    }
                    is WorkspaceWrite.CreateFolder -> {
                        val dir = SafeAtomicFileStore.resolveSafeFile(vaultRoot, write.path)
                        dir.mkdirs()
                    }
                    is WorkspaceWrite.RenameFolder -> {
                        recoveryJournal.moveEntryDurably(vaultRoot, write.path, write.toPath)
                        affectedPaths.add(write.path)
                        affectedPaths.add(write.toPath)
                    }
                    is WorkspaceWrite.DeleteFolder -> {
                        recoveryJournal.deleteEntryDurably(vaultRoot, write.path)
                        affectedPaths.add(write.path)
                    }
                    is WorkspaceWrite.SaveView -> {
                        recoveryJournal.writeTextDurably(vaultRoot, write.path, write.content)
                        affectedPaths.add(write.path)
                    }
                    is WorkspaceWrite.DeleteView -> {
                        recoveryJournal.deleteEntryDurably(vaultRoot, write.path)
                        affectedPaths.add(write.path)
                    }
                    is WorkspaceWrite.SaveVaultConfig -> {
                        VaultConfigCodec.write(vaultRoot, write.config, recoveryJournal)
                        affectedPaths.add(".tolaria/config.json")
                    }
                }
            }
        }
        if (affectedPaths.isNotEmpty()) {
            syncLedger.markPathsPending(vaultId, affectedPaths)
        }
        return affectedPaths.toList()
    }
}
