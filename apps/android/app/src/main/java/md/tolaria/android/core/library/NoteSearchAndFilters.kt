package md.tolaria.android.core.library

import md.tolaria.android.core.markdown.SystemMetadata
import md.tolaria.android.core.markdown.WikilinkResolver
import md.tolaria.android.model.AllNotesFileVisibility
import md.tolaria.android.model.FileKind
import md.tolaria.android.model.Note
import md.tolaria.android.model.PropertyDisplayMode
import md.tolaria.android.model.PropertyValue
import md.tolaria.android.model.PropertyValueKind
import md.tolaria.android.model.Tone
import md.tolaria.android.model.TypeDefinition
import md.tolaria.android.model.WorkspaceSnapshot
import java.net.URI

sealed interface CollectionScope {
    data object Inbox : CollectionScope
    data object AllNotes : CollectionScope
    data object Favorites : CollectionScope
    data object Archive : CollectionScope
    data object Trash : CollectionScope
    data class SavedViewScope(val viewId: String, val label: String) : CollectionScope
    data class TypeScope(val typeName: String, val label: String) : CollectionScope
    data class FolderScope(val folderPath: String) : CollectionScope
    data class NeighborhoodScope(val sourceNoteId: String) : CollectionScope

    val displayTitle: String
        get() = when (this) {
            Inbox -> "Inbox"
            AllNotes -> "All Notes"
            Favorites -> "Favorites"
            Archive -> "Archive"
            Trash -> "Recently deleted"
            is SavedViewScope -> label
            is TypeScope -> label
            is FolderScope -> folderPath.substringAfterLast('/').ifEmpty { folderPath }
            is NeighborhoodScope -> "Neighborhood"
        }

    val supportsArchiveFilter: Boolean
        get() = this is TypeScope || this is FolderScope
}

enum class ScopeArchiveFilter { OPEN, ARCHIVED }

data class NoteDisplayChip(
    val label: String,
    val tone: Tone,
    val colorHex: String? = null,
)

data class NoteSearchMatch(
    val matched: Boolean,
    val rank: Int,
    val score: Int,
)

object NoteLibraryEngine {
    private val imageExts = setOf("apng", "avif", "bmp", "gif", "ico", "jpeg", "jpg", "png", "svg", "tif", "tiff", "webp")
    private val pdfExts = setOf("pdf")
    private val statusKeys = setOf("status")
    private val dateKeys = listOf("date", "deadline", "due", "start", "end", "scheduled")
    private val listKeys = listOf("tags", "keywords", "categories", "labels")
    private val urlKeys = listOf("url", "uri", "link", "website")
    private val colorKeys = listOf("color", "colour", "accent", "tint")
    private val knownStatuses = setOf(
        "active", "archived", "blocked", "cancelled", "closed", "done", "draft",
        "dropped", "in progress", "mixed", "not started", "open", "paused", "pending", "published",
    )

    fun isInboxNote(note: Note): Boolean =
        note.isMarkdown && !note.archived && !note.organized && !note.type.equals("Type", ignoreCase = true)

    fun isAllNotesEntry(note: Note, visibility: AllNotesFileVisibility): Boolean {
        if (note.archived) return false
        if (note.isMarkdown) {
            val lowerPath = note.relativePath.lowercase()
            return !lowerPath.startsWith("attachments/") && !lowerPath.contains("/attachments/")
        }
        val ext = note.filename.substringAfterLast('.', "").lowercase()
        return when {
            ext in imageExts -> visibility.images
            ext in pdfExts -> visibility.pdfs
            else -> visibility.unsupported
        }
    }

    fun notesForScope(
        snapshot: WorkspaceSnapshot,
        scope: CollectionScope,
        archiveFilter: ScopeArchiveFilter = ScopeArchiveFilter.OPEN,
    ): List<Note> {
        val notes = snapshot.notes
        return when (scope) {
            CollectionScope.Inbox -> notes.filter(::isInboxNote)
            CollectionScope.AllNotes -> notes.filter { isAllNotesEntry(it, snapshot.vaultConfig.resolvedFileVisibility()) }
            CollectionScope.Archive -> notes.filter { it.isMarkdown && it.archived }
            CollectionScope.Trash -> emptyList()
            CollectionScope.Favorites -> orderedFavorites(notes)
            is CollectionScope.SavedViewScope -> {
                val view = snapshot.views.firstOrNull { it.id == scope.viewId } ?: return emptyList()
                SavedViewsEngine.evaluate(view, notes)
            }
            is CollectionScope.TypeScope -> {
                val wantArchived = archiveFilter == ScopeArchiveFilter.ARCHIVED
                val matched = notes.filter {
                    it.isMarkdown && it.archived == wantArchived && canonicalTypeMatches(it.type, scope.typeName)
                }
                val sort = snapshot.typeDefinitions[scope.typeName]?.sort
                SavedViewsEngine.sortNotes(matched, sort)
            }
            is CollectionScope.FolderScope -> {
                val wantArchived = archiveFilter == ScopeArchiveFilter.ARCHIVED
                val normFolder = scope.folderPath.trim('/')
                notes.filter { note ->
                    val archivedMatch = if (note.isMarkdown) note.archived == wantArchived else !wantArchived
                    val folder = note.folderPath.trim('/')
                    archivedMatch && (folder == normFolder || folder.startsWith("$normFolder/"))
                }
            }
            is CollectionScope.NeighborhoodScope -> {
                val source = snapshot.noteById(scope.sourceNoteId) ?: return emptyList()
                NeighborhoodBuilder.flatten(NeighborhoodBuilder.build(source, notes))
            }
        }
    }

    fun orderedFavorites(notes: List<Note>, limit: Int = 8): List<Note> =
        notes.filter { it.isMarkdown && !it.archived && it.favorite }
            .sortedWith(compareBy<Note>({ it.favoriteIndex == null }, { it.favoriteIndex ?: Int.MAX_VALUE }, { -(it.modifiedAt ?: 0L) }))
            .take(limit)

    fun canonicalTypeMatches(noteType: String, targetType: String): Boolean {
        val a = noteType.trim().lowercase()
        val b = targetType.trim().lowercase()
        return a == b || a == "${b}s" || "${a}s" == b
    }

    fun pluralizeTypeLabel(typeName: String, customLabel: String? = null): String {
        if (!customLabel.isNullOrBlank()) return customLabel.trim()
        val trimmed = typeName.trim()
        if (trimmed.equals("Person", ignoreCase = true)) return "People"
        return when {
            trimmed.endsWith("y", ignoreCase = true) && trimmed.length > 1 &&
                trimmed[trimmed.length - 2].lowercaseChar() !in setOf('a', 'e', 'i', 'o', 'u') ->
                trimmed.dropLast(1) + "ies"
            trimmed.endsWith("s", ignoreCase = true) -> trimmed
            else -> "${trimmed}s"
        }
    }

    fun availableDisplayPropertyFields(
        snapshot: WorkspaceSnapshot,
        scope: CollectionScope,
    ): List<Pair<String, String>> {
        val out = LinkedHashMap<String, String>()
        fun addField(key: String, label: String) {
            val trimmed = key.trim()
            if (trimmed.isEmpty()) return
            val norm = SystemMetadata.normalizeKey(trimmed)
            if (norm.isEmpty() || norm in setOf("title", "archived", "favorite", "organized", "order", "icon", "color", "width", "display")) return
            val existingKey = out.keys.firstOrNull { SystemMetadata.normalizeKey(it) == norm }
            if (existingKey == null) out[trimmed] = label
        }

        // Core built-in fields
        addField("type", "Type")
        addField("status", "Status")
        addField("tags", "Tags")
        addField("folder", "Folder")

        // Prioritize properties & relationships present in the active scope first, then across the whole vault
        val scopedNotes = notesForScope(snapshot, scope, ScopeArchiveFilter.OPEN)
        val orderedNotes = (scopedNotes + snapshot.notes).distinctBy { it.id }

        orderedNotes.forEach { note ->
            note.relationships.forEach { rel ->
                if (rel.values.isNotEmpty()) addField(rel.key, rel.label.ifBlank { SystemMetadata.humanizeKey(rel.key) })
            }
            note.properties.forEach { prop ->
                if (!SystemMetadata.isReservedKey(prop.key)) {
                    addField(prop.key, prop.label.ifBlank { SystemMetadata.humanizeKey(prop.key) })
                }
            }
        }

        // Also include any keys configured in Type definitions or display modes
        snapshot.typeDefinitions.values.forEach { td ->
            td.listPropertiesDisplay.forEach { key ->
                addField(key, SystemMetadata.humanizeKey(key))
            }
        }
        snapshot.vaultConfig.resolvedDisplayModes().keys.forEach { key ->
            if (!SystemMetadata.isReservedKey(key)) {
                addField(key, SystemMetadata.humanizeKey(key))
            }
        }

        return out.entries.map { it.key to it.value }
    }

    fun displayChipsForNote(
        note: Note,
        explicitKeys: List<String>,
        typeDefinitions: Map<String, TypeDefinition>,
        displayModes: Map<String, PropertyDisplayMode>,
    ): List<NoteDisplayChip> {
        val keys = explicitKeys.ifEmpty { typeDefinitions[note.type]?.listPropertiesDisplay.orEmpty() }
        return keys.flatMap { key -> chipsForKey(note, key, displayModes) }
    }

    private fun chipsForKey(
        note: Note,
        key: String,
        displayModes: Map<String, PropertyDisplayMode>,
    ): List<NoteDisplayChip> {
        val norm = key.trim().lowercase()
        if (norm.isEmpty()) return emptyList()
        if (norm in setOf("type", "isa", "is_a")) return listOf(NoteDisplayChip(note.type, note.typeTone))
        if (norm == "status") return if (note.status.isNotBlank()) listOf(NoteDisplayChip(note.status, statusTone(note.status))) else emptyList()
        if (norm == "tags") return note.tags.map { NoteDisplayChip("#$it", tagTone(it)) }
        if (norm == "folder") return if (note.folderPath.isNotBlank()) listOf(NoteDisplayChip(note.folderPath, Tone.GRAY)) else emptyList()

        note.relationships.firstOrNull {
            SystemMetadata.normalizeKey(it.key) == SystemMetadata.normalizeKey(key)
        }?.let { rel ->
            return rel.values.map { NoteDisplayChip(it.title, it.typeTone) }
        }

        val prop = note.properties.firstOrNull { it.key.equals(key, ignoreCase = true) } ?: return emptyList()
        val kind = detectPropertyKind(prop.key, prop.value, displayModes)
        val items = when (val v = prop.value) {
            is PropertyValue.ListVal -> v.values
            else -> listOf(v.asDisplayText())
        }
        return items.mapNotNull { raw ->
            val label = if (kind == PropertyValueKind.URL) extractHostLabel(raw) else truncateChip(raw)
            if (label.isBlank()) null
            else NoteDisplayChip(
                label = label,
                tone = when (kind) {
                    PropertyValueKind.STATUS -> statusTone(raw)
                    PropertyValueKind.URL -> Tone.BLUE
                    else -> Tone.GRAY
                },
                colorHex = if (kind == PropertyValueKind.COLOR) raw.trim() else null,
            )
        }
    }

    fun detectPropertyKind(
        key: String,
        value: PropertyValue,
        displayModes: Map<String, PropertyDisplayMode> = emptyMap(),
    ): PropertyValueKind {
        displayModes[key]?.let { mode ->
            return when (mode) {
                PropertyDisplayMode.TEXT -> PropertyValueKind.STRING
                PropertyDisplayMode.NUMBER -> PropertyValueKind.NUMBER
                PropertyDisplayMode.DATE -> PropertyValueKind.DATE
                PropertyDisplayMode.BOOLEAN -> PropertyValueKind.BOOLEAN
                PropertyDisplayMode.STATUS -> PropertyValueKind.STATUS
                PropertyDisplayMode.URL -> PropertyValueKind.URL
                PropertyDisplayMode.TAGS -> PropertyValueKind.LIST
                PropertyDisplayMode.COLOR -> PropertyValueKind.COLOR
            }
        }
        val lowerKey = key.trim().lowercase()
        if (value is PropertyValue.ListVal || listKeys.any { lowerKey == it || lowerKey.contains(it) }) return PropertyValueKind.LIST
        if (value is PropertyValue.BoolVal) return PropertyValueKind.BOOLEAN
        if (value is PropertyValue.NumberVal) return PropertyValueKind.NUMBER
        val str = value.asDisplayText().trim()
        if (statusKeys.any { lowerKey.contains(it) }) return PropertyValueKind.STATUS
        if (dateKeys.any { lowerKey.contains(it) } || Regex("^\\d{4}[-/]\\d{2}[-/]\\d{2}$").matches(str)) return PropertyValueKind.DATE
        if (urlKeys.any { lowerKey.contains(it) } || Regex("^https?://\\S+$", RegexOption.IGNORE_CASE).matches(str)) return PropertyValueKind.URL
        if (colorKeys.any { lowerKey.contains(it) } || Regex("^#[0-9a-fA-F]{3,8}$").matches(str)) return PropertyValueKind.COLOR
        if (str.lowercase() in knownStatuses) return PropertyValueKind.STATUS
        return PropertyValueKind.STRING
    }

    fun statusTone(status: String): Tone = when (status.trim().lowercase()) {
        "done", "shipped", "finished", "published" -> Tone.GREEN
        "active", "in progress" -> Tone.BLUE
        else -> Tone.ORANGE
    }

    fun tagTone(tag: String): Tone {
        val tones = listOf(Tone.BLUE, Tone.GREEN, Tone.ORANGE, Tone.PURPLE, Tone.RED)
        val sum = tag.sumOf { it.code }
        return tones[sum % tones.size]
    }

    private fun extractHostLabel(raw: String): String {
        val candidate = if (raw.startsWith("http://", true) || raw.startsWith("https://", true)) raw else "https://$raw"
        val host = runCatching { URI(candidate).host }.getOrNull()
        return truncateChip(host ?: raw)
    }

    private fun truncateChip(raw: String): String {
        val trimmed = raw.trim()
        return if (trimmed.length > 40) trimmed.take(37) + "..." else trimmed
    }

    /**
     * Quick Open ranking (L25):
     * 0 = exact title, 1 = exact alias/filename/stem, 2 = title prefix,
     * 3 = alias/filename prefix, 4 = fuzzy identity, 5 = other identity text, 6 = snippet/status.
     * Excludes archived notes; caps at 16.
     */
    fun quickOpen(notes: List<Note>, query: String, maxResults: Int = 16): List<Note> {
        val normQuery = WikilinkResolver.normalizeSearchText(query)
        val activeNotes = notes.filter { !it.archived }
        if (normQuery.isEmpty()) return activeNotes.take(maxResults)

        return activeNotes.mapIndexedNotNull { index, note ->
            val match = identitySearchMatch(note, normQuery)
            val finalMatch = if (match.matched) {
                match
            } else {
                val fallbackText = WikilinkResolver.normalizeSearchText("${note.snippet} ${note.status}")
                val pos = fallbackText.indexOf(normQuery)
                if (pos >= 0) NoteSearchMatch(true, rank = 6, score = -pos) else null
            }
            finalMatch?.let { Triple(note, it, index) }
        }.sortedWith(
            compareBy<Triple<Note, NoteSearchMatch, Int>>({ it.second.rank }, { -it.second.score }, { it.third }),
        ).take(maxResults).map { it.first }
    }

    fun identitySearchMatch(note: Note, normalizedQuery: String): NoteSearchMatch {
        if (normalizedQuery.isEmpty()) return NoteSearchMatch(true, 0, Int.MAX_VALUE)
        val queryForms = searchForms(normalizedQuery)
        val filename = note.filename
        val candidates = buildList {
            add(Candidate(note.title, exactRank = 0, prefixRank = 2, fuzzyRank = 4))
            note.aliases.forEach { add(Candidate(it, exactRank = 1, prefixRank = 3, fuzzyRank = 4)) }
            add(Candidate(filename, exactRank = 1, prefixRank = 3, fuzzyRank = 4))
            add(Candidate(filename.removeSuffix(".md"), exactRank = 1, prefixRank = 3, fuzzyRank = 4))
        }
        var best = NoteSearchMatch(false, Int.MAX_VALUE, 0)
        for (cand in candidates) {
            for (targetForm in searchForms(cand.value)) {
                for (qForm in queryForms) {
                    val m = matchForm(qForm, targetForm, cand)
                    if (isBetter(m, best)) best = m
                }
            }
        }
        if (best.matched) return best

        val identityText = WikilinkResolver.normalizeSearchText(
            listOf(note.title, note.aliases.joinToString(" "), filename, note.type, note.tags.joinToString(" "), note.relativePath).joinToString(" "),
        )
        val idx = identityText.indexOf(normalizedQuery)
        return if (idx >= 0) NoteSearchMatch(true, rank = 5, score = -idx) else NoteSearchMatch(false, Int.MAX_VALUE, 0)
    }

    /**
     * Scoped collection filter matching normalized title, snippet, and visible chip labels (L27).
     */
    fun matchesScopedFilter(
        note: Note,
        query: String,
        explicitKeys: List<String>,
        typeDefinitions: Map<String, TypeDefinition>,
        displayModes: Map<String, PropertyDisplayMode>,
    ): Boolean {
        val norm = WikilinkResolver.normalizeSearchText(query)
        if (norm.isEmpty()) return true
        val chipLabels = displayChipsForNote(note, explicitKeys, typeDefinitions, displayModes).map { it.label }
        val haystack = WikilinkResolver.normalizeSearchText(
            (listOf(note.title, note.snippet, note.type, note.status, note.folderPath) + chipLabels).joinToString(" "),
        )
        return haystack.contains(norm)
    }

    fun fuzzyMatch(query: String, target: String): Pair<Boolean, Int> {
        var qi = 0
        var score = 0
        var lastMatch = -1
        for (ti in target.indices) {
            if (qi >= query.length) break
            if (target[ti] == query[qi]) {
                if (ti == lastMatch + 1) score += 2
                if (ti == 0 || target[ti - 1] == ' ' || target[ti - 1] == '-') score += 3
                score += 1
                lastMatch = ti
                qi++
            }
        }
        return (qi == query.length) to score
    }

    private data class Candidate(val value: String, val exactRank: Int, val prefixRank: Int, val fuzzyRank: Int)

    private fun matchForm(queryForm: String, targetForm: String, cand: Candidate): NoteSearchMatch {
        if (targetForm == queryForm) return NoteSearchMatch(true, cand.exactRank, Int.MAX_VALUE)
        if (targetForm.startsWith(queryForm)) return NoteSearchMatch(true, cand.prefixRank, -targetForm.length)
        val (ok, score) = fuzzyMatch(queryForm, targetForm)
        return if (ok) NoteSearchMatch(true, cand.fuzzyRank, score) else NoteSearchMatch(false, Int.MAX_VALUE, 0)
    }

    private fun isBetter(candidate: NoteSearchMatch, current: NoteSearchMatch): Boolean {
        if (!candidate.matched) return false
        if (!current.matched) return true
        if (candidate.rank != current.rank) return candidate.rank < current.rank
        return candidate.score > current.score
    }

    private fun searchForms(value: String): List<String> {
        val norm = WikilinkResolver.normalizeSearchText(value)
        val stem = norm.removeSuffix(".md")
        val slug = stem.replace(Regex("[^a-z0-9]+"), "-").trim('-')
        return listOf(norm, stem, slug).filter { it.isNotEmpty() }.distinct()
    }
}

/**
 * Tracks session recent searches (max 5 unique normalized) and recent notes (max 8) (L26).
 */
class QuickOpenSessionRecents {
    private val _recentQueries = ArrayDeque<String>()
    private val _recentNoteIds = ArrayDeque<String>()

    val recentQueries: List<String> get() = _recentQueries.toList()
    val recentNoteIds: List<String> get() = _recentNoteIds.toList()

    fun recordQuery(raw: String) {
        val trimmed = raw.trim()
        val norm = WikilinkResolver.normalizeSearchText(trimmed)
        if (norm.isEmpty()) return
        _recentQueries.removeAll { WikilinkResolver.normalizeSearchText(it) == norm }
        _recentQueries.addFirst(trimmed)
        while (_recentQueries.size > 5) _recentQueries.removeLast()
    }

    fun recordNote(noteId: String) {
        if (noteId.isBlank()) return
        _recentNoteIds.remove(noteId)
        _recentNoteIds.addFirst(noteId)
        while (_recentNoteIds.size > 8) _recentNoteIds.removeLast()
    }
}
