package md.tolaria.android.core.storage

import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import md.tolaria.android.model.FileKind
import md.tolaria.android.model.Note
import md.tolaria.android.model.Tone
import md.tolaria.android.model.WorkspaceSnapshot
import md.tolaria.android.model.WorkspaceSource
import java.io.File

@Serializable
private data class CachedNotePreview(
    val id: String,
    val path: String,
    val title: String,
    val type: String,
    val tone: String,
    val status: String,
    val snippet: String,
    val tags: List<String>,
    val favorite: Boolean,
    val favoriteIndex: Int? = null,
    val archived: Boolean,
    val organized: Boolean,
    val icon: String? = null,
    val fileKind: String = "MARKDOWN",
    val modifiedAt: Long? = null,
    val createdAt: Long? = null,
)

@Serializable
private data class CachedVaultSnapshot(
    val vaultId: String,
    val label: String,
    val alias: String? = null,
    val vaultPath: String,
    val isGit: Boolean = false,
    val selectedNoteId: String? = null,
    val folderPaths: List<String> = emptyList(),
    val notes: List<CachedNotePreview> = emptyList(),
)

/**
 * Persists a lightweight read-only metadata preview so large vaults render their list immediately
 * on cold launch while live disk indexing runs in the background (L03, V05, R01).
 */
class WorkspaceSnapshotCache(private val appFilesRoot: File) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val cacheDir: File get() = File(appFilesRoot, ".tolaria-mobile-config/snapshot-cache")

    private fun cacheFile(vaultId: String): File = File(cacheDir, "${vaultId.lowercase()}.json")

    fun save(snapshot: WorkspaceSnapshot) {
        if (snapshot.source.isCachedPreview) return
        val cached = CachedVaultSnapshot(
            vaultId = snapshot.source.vaultId,
            label = snapshot.source.label,
            alias = snapshot.source.alias,
            vaultPath = snapshot.source.vaultPath,
            isGit = snapshot.source.isGit,
            selectedNoteId = snapshot.selectedNoteId,
            folderPaths = snapshot.folderPaths,
            notes = snapshot.notes.map { n ->
                CachedNotePreview(
                    id = n.id,
                    path = n.relativePath,
                    title = n.title,
                    type = n.type,
                    tone = n.typeTone.name,
                    status = n.status,
                    snippet = n.snippet,
                    tags = n.tags,
                    favorite = n.favorite,
                    favoriteIndex = n.favoriteIndex,
                    archived = n.archived,
                    organized = n.organized,
                    icon = n.icon,
                    fileKind = n.fileKind.name,
                    modifiedAt = n.modifiedAt,
                    createdAt = n.createdAt,
                )
            },
        )
        runCatching {
            SafeAtomicFileStore.writeTextAtomically(cacheFile(snapshot.source.vaultId), json.encodeToString(cached))
        }
    }

    fun loadPreview(vaultId: String): WorkspaceSnapshot? {
        val file = cacheFile(vaultId)
        if (!file.exists()) return null
        return runCatching {
            val cached = json.decodeFromString<CachedVaultSnapshot>(file.readText(Charsets.UTF_8))
            WorkspaceSnapshot(
                source = WorkspaceSource(
                    vaultId = cached.vaultId,
                    label = cached.label,
                    alias = cached.alias,
                    vaultPath = cached.vaultPath,
                    isGit = cached.isGit,
                    isCachedPreview = true,
                ),
                notes = cached.notes.map { n ->
                    Note(
                        id = n.id,
                        path = n.path,
                        title = n.title,
                        type = n.type,
                        typeTone = runCatching { Tone.valueOf(n.tone) }.getOrDefault(Tone.GRAY),
                        status = n.status,
                        snippet = n.snippet,
                        tags = n.tags,
                        favorite = n.favorite,
                        favoriteIndex = n.favoriteIndex,
                        archived = n.archived,
                        organized = n.organized,
                        icon = n.icon,
                        fileKind = runCatching { FileKind.valueOf(n.fileKind) }.getOrDefault(FileKind.MARKDOWN),
                        modifiedAt = n.modifiedAt,
                        createdAt = n.createdAt,
                        workspace = cached.label,
                        workspaceAlias = cached.alias,
                        rawContent = null, // Never allow writes from cached preview (V05, R01)
                    )
                },
                folderPaths = cached.folderPaths,
                selectedNoteId = cached.selectedNoteId,
            )
        }.getOrNull()
    }
}
