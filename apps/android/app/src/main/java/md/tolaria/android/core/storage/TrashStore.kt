package md.tolaria.android.core.storage

import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import md.tolaria.android.model.Note
import java.io.File
import java.util.UUID

@Serializable
data class TrashedNote(
    val id: String,
    val originalRelativePath: String,
    val title: String,
    val type: String = "Note",
    val snippet: String = "",
    val folderPath: String = "",
    val trashedAt: Long,
    val storedFilename: String,
)

@Serializable
private data class TrashManifest(
    val items: List<TrashedNote> = emptyList(),
)

/**
 * Real recoverable vault-local Trash store (`.tolaria-trash/`) for "Recently deleted".
 * Moving a note to trash preserves its exact Markdown bytes and original relative path
 * so Restore returns it cleanly (collision-safe) and Purge/Empty deletes it permanently.
 */
object TrashStore {
    const val TRASH_DIR_NAME = ".tolaria-trash"
    private const val FILES_DIR_NAME = "files"
    private const val MANIFEST_NAME = "manifest.json"
    private val json = Json { ignoreUnknownKeys = true; prettyPrint = true }

    private fun trashDir(vaultRoot: File): File = File(vaultRoot, TRASH_DIR_NAME)
    private fun filesDir(vaultRoot: File): File = File(trashDir(vaultRoot), FILES_DIR_NAME)
    private fun manifestFile(vaultRoot: File): File = File(trashDir(vaultRoot), MANIFEST_NAME)

    fun listTrashed(vaultRoot: File): List<TrashedNote> {
        val mf = manifestFile(vaultRoot)
        if (!mf.isFile) return emptyList()
        val parsed = runCatching { json.decodeFromString<TrashManifest>(mf.readText(Charsets.UTF_8)) }.getOrNull()
            ?: return emptyList()
        val fDir = filesDir(vaultRoot)
        return parsed.items
            .filter { File(fDir, it.storedFilename).isFile }
            .sortedByDescending { it.trashedAt }
    }

    fun readTrashedContent(vaultRoot: File, item: TrashedNote): String? {
        val file = File(filesDir(vaultRoot), item.storedFilename)
        return if (file.isFile) runCatching { file.readText(Charsets.UTF_8) }.getOrNull() else null
    }

    fun moveToTrash(vaultRoot: File, note: Note, contentOverride: String? = null): TrashedNote? {
        val src = runCatching { SafeAtomicFileStore.resolveSafeFile(vaultRoot, note.relativePath) }.getOrNull()
        val raw = contentOverride
            ?: note.rawContent
            ?: src?.takeIf { it.isFile }?.let { runCatching { it.readText(Charsets.UTF_8) }.getOrNull() }
            ?: return null

        ensureGitExcluded(vaultRoot)
        val id = "trash-" + UUID.randomUUID().toString().take(12)
        val storedName = "$id.md"
        val destFile = File(filesDir(vaultRoot), storedName)
        SafeAtomicFileStore.writeTextAtomically(destFile, raw)

        val item = TrashedNote(
            id = id,
            originalRelativePath = note.relativePath,
            title = note.title.ifBlank { note.filename.removeSuffix(".md") },
            type = note.type,
            snippet = note.snippet,
            folderPath = note.folderPath,
            trashedAt = System.currentTimeMillis(),
            storedFilename = storedName,
        )
        val existing = listTrashed(vaultRoot)
        saveManifest(vaultRoot, listOf(item) + existing)
        return item
    }

    fun restore(vaultRoot: File, trashedId: String): Pair<TrashedNote, String>? {
        val items = listTrashed(vaultRoot)
        val target = items.firstOrNull { it.id == trashedId } ?: return null
        val stored = File(filesDir(vaultRoot), target.storedFilename)
        if (!stored.isFile) return null
        val content = stored.readText(Charsets.UTF_8)

        val destRel = collisionSafeRestorePath(vaultRoot, target.originalRelativePath)
        val destFile = SafeAtomicFileStore.resolveSafeFile(vaultRoot, destRel)
        SafeAtomicFileStore.writeTextAtomically(destFile, content)
        stored.delete()
        saveManifest(vaultRoot, items.filterNot { it.id == trashedId })
        return target to destRel
    }

    fun purge(vaultRoot: File, trashedId: String): Boolean {
        val items = listTrashed(vaultRoot)
        val target = items.firstOrNull { it.id == trashedId } ?: return false
        File(filesDir(vaultRoot), target.storedFilename).delete()
        saveManifest(vaultRoot, items.filterNot { it.id == trashedId })
        return true
    }

    fun emptyTrash(vaultRoot: File): Int {
        val items = listTrashed(vaultRoot)
        items.forEach { File(filesDir(vaultRoot), it.storedFilename).delete() }
        saveManifest(vaultRoot, emptyList())
        return items.size
    }

    private fun saveManifest(vaultRoot: File, items: List<TrashedNote>) {
        val mf = manifestFile(vaultRoot)
        SafeAtomicFileStore.writeTextAtomically(mf, json.encodeToString(TrashManifest(items)))
    }

    private fun collisionSafeRestorePath(vaultRoot: File, originalRel: String): String {
        val first = runCatching { SafeAtomicFileStore.resolveSafeFile(vaultRoot, originalRel) }.getOrNull()
        if (first != null && !first.exists()) return originalRel
        val dot = originalRel.lastIndexOf('.')
        val slash = originalRel.lastIndexOf('/')
        val stem = if (dot > slash) originalRel.substring(0, dot) else originalRel
        val ext = if (dot > slash) originalRel.substring(dot) else ""
        var counter = 2
        while (counter < 1000) {
            val candidate = "$stem ($counter)$ext"
            val f = runCatching { SafeAtomicFileStore.resolveSafeFile(vaultRoot, candidate) }.getOrNull()
            if (f != null && !f.exists()) return candidate
            counter++
        }
        return "$stem-${System.currentTimeMillis()}$ext"
    }

    private fun ensureGitExcluded(vaultRoot: File) {
        val gitInfo = File(vaultRoot, ".git/info")
        if (!gitInfo.isDirectory) return
        val exclude = File(gitInfo, "exclude")
        runCatching {
            val current = if (exclude.isFile) exclude.readText(Charsets.UTF_8) else ""
            if (!current.lines().any { it.trim() == TRASH_DIR_NAME || it.trim() == "$TRASH_DIR_NAME/" }) {
                val sep = if (current.isEmpty() || current.endsWith("\n")) "" else "\n"
                exclude.writeText("$current$sep$TRASH_DIR_NAME/\n", Charsets.UTF_8)
            }
        }
    }
}
