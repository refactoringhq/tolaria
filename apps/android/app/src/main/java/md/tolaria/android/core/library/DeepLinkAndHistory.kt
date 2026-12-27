package md.tolaria.android.core.library

import md.tolaria.android.core.storage.VaultCatalogStore
import md.tolaria.android.model.Note
import md.tolaria.android.model.VaultSummary
import md.tolaria.android.model.WorkspaceSnapshot
import java.net.URI
import java.net.URLDecoder
import java.net.URLEncoder

sealed interface ParsedDeepLink {
    data object Ignored : ParsedDeepLink
    data class Invalid(val error: String) : ParsedDeepLink
    data class OpenNote(val vaultSlug: String, val relativePath: String) : ParsedDeepLink
}

sealed interface DeepLinkVaultResolution {
    data class Matched(val vault: VaultSummary) : DeepLinkVaultResolution
    data object Unknown : DeepLinkVaultResolution
    data object Ambiguous : DeepLinkVaultResolution
}

/**
 * Parses, builds, and resolves `tolaria://<vault-alias>/<encoded-relative-path>` links
 * rejecting path traversal, encoded separators, and malformed segments (L16, V33, E15).
 */
object DeepLinkCodec {
    const val SCHEME = "tolaria"

    fun parse(rawUrl: String): ParsedDeepLink {
        val uri = runCatching { URI(rawUrl) }.getOrNull() ?: return ParsedDeepLink.Invalid("malformed_url")
        if (!SCHEME.equals(uri.scheme, ignoreCase = true)) return ParsedDeepLink.Ignored
        val host = uri.host?.trim().orEmpty()
        if (host.lowercase() in setOf("qa", "mobile-ui-lab")) return ParsedDeepLink.Ignored
        if (host.isEmpty()) return ParsedDeepLink.Invalid("missing_vault")

        val pathMatch = Regex("^tolaria://[^/?#]+(/([^?#]*))", RegexOption.IGNORE_CASE).find(rawUrl)
            ?: return ParsedDeepLink.Invalid("missing_path")
        val encodedPath = pathMatch.groupValues[2].trimStart('/')
        if (encodedPath.isEmpty()) return ParsedDeepLink.Invalid("missing_path")

        val decodedSegments = mutableListOf<String>()
        for (segment in encodedPath.split('/')) {
            if (segment.isEmpty()) return ParsedDeepLink.Invalid("unsafe_path")
            val decoded = runCatching { URLDecoder.decode(segment, "UTF-8") }.getOrNull()
                ?: return ParsedDeepLink.Invalid("unsafe_path")
            if (decoded.isEmpty() || decoded == "." || decoded == ".." || decoded.contains('/') || decoded.contains('\\')) {
                return ParsedDeepLink.Invalid("unsafe_path")
            }
            decodedSegments.add(decoded)
        }
        return ParsedDeepLink.OpenNote(vaultSlug = host, relativePath = decodedSegments.joinToString("/"))
    }

    fun buildForNote(note: Note, vaultAlias: String?, vaultLabel: String): String? {
        val relPath = note.relativePath.replace('\\', '/').trim().trim('/')
        if (relPath.isEmpty() || relPath.contains("://")) return null
        val segments = relPath.split('/')
        if (segments.any { it.isEmpty() || it == "." || it == ".." || it.contains('\\') }) return null
        val slug = VaultCatalogStore.slugifyAlias(vaultAlias?.ifBlank { null } ?: vaultLabel)
        if (slug.isEmpty()) return null
        val encoded = segments.joinToString("/") { URLEncoder.encode(it, "UTF-8").replace("+", "%20") }
        return "$SCHEME://$slug/$encoded"
    }

    fun resolveVault(slug: String, vaults: List<VaultSummary>): DeepLinkVaultResolution {
        val target = slug.lowercase()
        val matches = vaults.filter { vault ->
            vault.alias?.lowercase() == target ||
                VaultCatalogStore.slugifyAlias(vault.label) == target ||
                VaultCatalogStore.slugifyAlias(vault.id) == target
        }
        return when (matches.size) {
            0 -> DeepLinkVaultResolution.Unknown
            1 -> DeepLinkVaultResolution.Matched(matches.first())
            else -> DeepLinkVaultResolution.Ambiguous
        }
    }

    fun resolveNoteId(snapshot: WorkspaceSnapshot, relativePath: String): String? {
        val expected = relativePath.replace('\\', '/').trim('/')
        return snapshot.notes.firstOrNull { it.relativePath.replace('\\', '/').trim('/') == expected }?.id
    }
}

data class NavigationDestination(
    val scope: CollectionScope,
    val archiveFilter: ScopeArchiveFilter = ScopeArchiveFilter.OPEN,
    val selectedNoteId: String? = null,
)

/**
 * 100-entry Back/Forward navigation history preserving scope, Open/Archived filter, and selected note,
 * plus path rewrite tracking across renames/moves (L14).
 */
class NavigationHistory(private val maxSize: Int = 100) {
    private val entries = mutableListOf<NavigationDestination>()
    private var cursor: Int = -1

    val canGoBack: Boolean get() = cursor > 0
    val canGoForward: Boolean get() = cursor >= 0 && cursor < entries.lastIndex
    val current: NavigationDestination? get() = entries.getOrNull(cursor)

    fun record(destination: NavigationDestination) {
        if (current == destination) return
        if (cursor < entries.lastIndex) {
            entries.subList(cursor + 1, entries.size).clear()
        }
        entries.add(destination)
        if (entries.size > maxSize) {
            entries.removeAt(0)
        }
        cursor = entries.lastIndex
    }

    fun goBack(): NavigationDestination? {
        if (!canGoBack) return null
        cursor -= 1
        return entries[cursor]
    }

    fun goForward(): NavigationDestination? {
        if (!canGoForward) return null
        cursor += 1
        return entries[cursor]
    }

    fun rewriteNotePath(oldPath: String, newPath: String) {
        for (i in entries.indices) {
            val item = entries[i]
            val updatedScope = if (item.scope is CollectionScope.NeighborhoodScope && item.scope.sourceNoteId == oldPath) {
                CollectionScope.NeighborhoodScope(newPath)
            } else item.scope
            val updatedNote = if (item.selectedNoteId == oldPath) newPath else item.selectedNoteId
            entries[i] = item.copy(scope = updatedScope, selectedNoteId = updatedNote)
        }
    }

    fun rewriteFolderPath(oldFolder: String, newFolder: String) {
        for (i in entries.indices) {
            val item = entries[i]
            val scope = item.scope
            val nextScope = if (scope is CollectionScope.FolderScope) {
                when {
                    scope.folderPath == oldFolder -> CollectionScope.FolderScope(newFolder)
                    scope.folderPath.startsWith("$oldFolder/") ->
                        CollectionScope.FolderScope("$newFolder/${scope.folderPath.removePrefix("$oldFolder/")}")
                    else -> scope
                }
            } else scope
            val nextNote = item.selectedNoteId?.let { id ->
                if (id.startsWith("$oldFolder/")) "$newFolder/${id.removePrefix("$oldFolder/")}" else id
            }
            entries[i] = item.copy(scope = nextScope, selectedNoteId = nextNote)
        }
    }

    fun clear() {
        entries.clear()
        cursor = -1
    }
}

/**
 * Dedicated wikilink trail (A -> B -> C) kept separate from direct list return (L15).
 */
class WikilinkTrail {
    private val stack = mutableListOf<String>()

    val depth: Int get() = stack.size
    val canRetrace: Boolean get() = stack.size > 1
    val currentNoteId: String? get() = stack.lastOrNull()
    val previousNoteId: String? get() = if (stack.size >= 2) stack[stack.lastIndex - 1] else null

    fun resetTo(noteId: String) {
        stack.clear()
        stack.add(noteId)
    }

    fun follow(targetNoteId: String) {
        if (targetNoteId.isBlank() || targetNoteId == currentNoteId) return
        stack.add(targetNoteId)
    }

    fun popPrevious(): String? {
        if (stack.size <= 1) return null
        stack.removeAt(stack.lastIndex)
        return stack.lastOrNull()
    }

    fun clear() {
        stack.clear()
    }
}
