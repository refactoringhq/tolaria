package md.tolaria.android.core.workspace

import md.tolaria.android.core.markdown.NoteDeriver
import md.tolaria.android.model.Note
import md.tolaria.android.model.TypeDefinition

data class WikilinkRewriteSpec(
    val newTarget: String,
    val targetRewrites: Map<String, String>,
)

/**
 * Portable filename/folder validation and vault-wide inbound wikilink & Type document rewriting
 * for W15 (renameNoteFile), W16 (moveNoteToFolder), W23 (renameFolder), W28 (renameTypeDefinition).
 */
object WorkspacePathRewriter {
    private val wikilinkRegex = Regex("\\[\\[([^\\]|]+)(\\|[^\\]]*)?\\]\\]")
    private val invalidSegmentChars = Regex("[<>:\"/\\\\|?*\\x00-\\x1F]")

    fun slugifyStem(raw: String): String =
        raw.trim().lowercase()
            .replace(Regex("['\"`]"), "")
            .replace(Regex("[^a-z0-9]+"), "-")
            .trim('-')
            .ifEmpty { "untitled" }

    fun validatePortableSegment(raw: String): String? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty() || trimmed == "." || trimmed == "..") return null
        if (invalidSegmentChars.containsMatchIn(trimmed)) return null
        return trimmed
    }

    fun normalizeFolderPath(raw: String?): String {
        if (raw.isNullOrBlank()) return ""
        return raw.replace('\\', '/').split('/').map { it.trim() }
            .filter { it.isNotEmpty() && it != "." && it != ".." }
            .joinToString("/")
    }

    fun folderContains(folderPath: String, candidatePath: String): Boolean {
        val folder = normalizeFolderPath(folderPath)
        val cand = normalizeFolderPath(candidatePath)
        if (folder.isEmpty() || cand.isEmpty()) return false
        return cand == folder || cand.startsWith("$folder/")
    }

    fun renameSubtreePath(path: String, oldFolder: String, newFolder: String): String {
        val normOld = normalizeFolderPath(oldFolder)
        val normNew = normalizeFolderPath(newFolder)
        val normPath = path.replace('\\', '/').trim('/')
        return when {
            normPath == normOld -> normNew
            normPath.startsWith("$normOld/") -> "$normNew/${normPath.removePrefix("$normOld/")}"
            else -> normPath
        }
    }

    fun buildNoteRewriteSpec(previous: Note, nextPath: String): WikilinkRewriteSpec {
        val prevPath = previous.relativePath
        val newStem = nextPath.removeSuffix(".md")
        val prevStem = prevPath.removeSuffix(".md")
        val prevFilename = previous.filename
        val prevFilenameStem = prevFilename.removeSuffix(".md")
        val localTargets = linkedSetOf(
            previous.title,
            prevStem,
            prevPath,
            prevFilenameStem,
            prevFilename,
        ).filter { it.isNotBlank() }

        val rewrites = LinkedHashMap<String, String>()
        for (t in localTargets) rewrites[t] = newStem
        val alias = previous.workspaceAlias?.trim()?.ifEmpty { null }
        if (alias != null) {
            for (t in localTargets) {
                rewrites["$alias/$t"] = "$alias/$newStem"
                rewrites["${alias.lowercase()}/$t"] = "${alias.lowercase()}/$newStem"
            }
        }
        return WikilinkRewriteSpec(newTarget = newStem, targetRewrites = rewrites)
    }

    fun rewriteContentWikilinks(content: String, specs: List<WikilinkRewriteSpec>): String {
        if (specs.isEmpty()) return content
        val merged = LinkedHashMap<String, String>()
        for (spec in specs) merged.putAll(spec.targetRewrites)
        return wikilinkRegex.replace(content) { match ->
            val rawTarget = match.groupValues[1].trim()
            val aliasPart = match.groupValues[2]
            val hashIdx = rawTarget.indexOf('#')
            val targetOnly = if (hashIdx >= 0) rawTarget.substring(0, hashIdx).trim() else rawTarget
            val fragment = if (hashIdx >= 0) rawTarget.substring(hashIdx) else ""
            val replacement = merged[targetOnly] ?: merged.entries.firstOrNull { it.key.equals(targetOnly, ignoreCase = true) }?.value
            if (replacement != null) "[[$replacement$fragment$aliasPart]]" else match.value
        }
    }

    fun rewriteNotesAndTypes(
        notes: List<Note>,
        typeDefinitions: Map<String, TypeDefinition>,
        specs: List<WikilinkRewriteSpec>,
    ): Triple<List<Note>, Map<String, TypeDefinition>, List<Pair<String, String>>> {
        if (specs.isEmpty()) return Triple(notes, typeDefinitions, emptyList())
        val modifiedFiles = mutableListOf<Pair<String, String>>()
        val nextNotes = notes.map { note ->
            val raw = note.rawContent ?: return@map note
            val rewritten = rewriteContentWikilinks(raw, specs)
            if (rewritten == raw) note
            else {
                modifiedFiles.add(note.relativePath to rewritten)
                NoteDeriver.deriveMarkdownNote(
                    relativePath = note.relativePath,
                    rawContent = rewritten,
                    workspaceLabel = note.workspace,
                    workspaceAlias = note.workspaceAlias,
                    modifiedAt = note.modifiedAt,
                    createdAt = note.createdAt,
                    typeDefinitions = typeDefinitions,
                    previousNote = note,
                )
            }
        }
        val nextTypes = typeDefinitions.mapValues { (_, def) ->
            val raw = def.rawContent ?: return@mapValues def
            val rewritten = rewriteContentWikilinks(raw, specs)
            if (rewritten == raw) def
            else {
                if (modifiedFiles.none { it.first == def.path }) {
                    modifiedFiles.add(def.path to rewritten)
                }
                NoteDeriver.deriveTypeDefinition(def.path, rewritten) ?: def.copy(rawContent = rewritten)
            }
        }
        return Triple(NoteDeriver.resolveRelationshipTargets(nextNotes), nextTypes, modifiedFiles)
    }

    fun uniqueNotePath(notes: List<Note>, basePath: String): String {
        val existingLower = notes.map { it.relativePath.lowercase() }.toSet()
        if (basePath.lowercase() !in existingLower) return basePath
        val extIdx = basePath.lastIndexOf('.')
        val stem = if (extIdx > basePath.lastIndexOf('/')) basePath.substring(0, extIdx) else basePath
        val ext = if (extIdx > basePath.lastIndexOf('/')) basePath.substring(extIdx) else ""
        var counter = 2
        while (true) {
            val candidate = "$stem-$counter$ext"
            if (candidate.lowercase() !in existingLower) return candidate
            counter++
        }
    }
}
