package md.tolaria.android.core.markdown

import md.tolaria.android.model.Note
import java.text.Normalizer

data class ParsedWikilink(
    val target: String,
    val display: String,
    val fragment: String? = null,
)

object WikilinkResolver {
    private val singleLinkRegex = Regex("^\\[\\[([^\\]|]+)(?:\\|([^\\]]+))?\\]\\]$")
    private val bodyLinkRegex = Regex("\\[\\[([^\\]|]+)(?:\\|([^\\]]+))?\\]\\]")
    private val diacriticRegex = Regex("\\p{Mn}+")

    fun parseSingle(raw: String): ParsedWikilink? {
        val match = singleLinkRegex.matchEntire(raw.trim()) ?: return null
        val fullTarget = match.groupValues[1].trim()
        val hashIdx = fullTarget.indexOf('#')
        val target = if (hashIdx >= 0) fullTarget.substring(0, hashIdx).trim() else fullTarget
        val fragment = if (hashIdx >= 0) fullTarget.substring(hashIdx + 1).trim().ifEmpty { null } else null
        val display = match.groupValues[2].ifBlank { target }.trim()
        return ParsedWikilink(target = target, display = display, fragment = fragment)
    }

    fun extractBodyTargets(body: String): List<String> =
        bodyLinkRegex.findAll(body)
            .map { it.groupValues[1].substringBefore('#').trim() }
            .filter { it.isNotEmpty() }
            .distinct()
            .toList()

    fun normalizeTarget(raw: String): String {
        val withoutHash = raw.substringBefore('#')
        return normalizeSearchText(withoutHash).removeSuffix(".md")
    }

    fun normalizeSearchText(value: String): String {
        val nfkd = Normalizer.normalize(value, Normalizer.Form.NFKD)
        return diacriticRegex.replace(nfkd, "").trim().lowercase()
    }

    fun resolveNote(notes: List<Note>, rawTarget: String): Note? {
        val normalized = normalizeTarget(rawTarget)
        if (normalized.isEmpty()) return null

        val workspaceAliases = notes.mapNotNull { it.workspaceAlias?.trim()?.lowercase()?.ifEmpty { null } }.toSet()
        val segments = normalized.split('/').filter { it.isNotEmpty() }
        val candidateAlias = if (segments.size > 1) segments.first() else null
        val workspaceAlias = candidateAlias?.takeIf { it in workspaceAliases }
        val targetWithoutWorkspace = if (workspaceAlias != null) segments.drop(1).joinToString("/") else normalized
        val lastSegment = segments.lastOrNull() ?: normalized
        val humanizedLast = lastSegment.replace('-', ' ').takeIf { it != lastSegment }

        val candidates = if (workspaceAlias != null) {
            notes.filter { it.workspaceAlias?.trim()?.lowercase() == workspaceAlias }
        } else {
            notes
        }

        // 1. Path suffix
        if (targetWithoutWorkspace.contains('/')) {
            candidates.firstOrNull { note ->
                val stem = normalizeTarget(note.relativePath)
                stem == targetWithoutWorkspace || stem.endsWith("/$targetWithoutWorkspace")
            }?.let { return it }
        }

        // 2. Filename stem
        candidates.firstOrNull { note ->
            val fileStem = normalizeTarget(note.filename)
            fileStem == normalized || fileStem == targetWithoutWorkspace || fileStem == lastSegment
        }?.let { return it }

        // 3. Alias
        candidates.firstOrNull { note ->
            note.aliases.any { alias ->
                val normAlias = normalizeTarget(alias)
                normAlias == normalized || normAlias == targetWithoutWorkspace
            }
        }?.let { return it }

        // 4. Title
        return candidates.firstOrNull { note ->
            val normTitle = normalizeTarget(note.title)
            normTitle == normalized ||
                normTitle == targetWithoutWorkspace ||
                normTitle == lastSegment ||
                (humanizedLast != null && normTitle == humanizedLast)
        }
    }

    fun targetForNote(note: Note, sourceNote: Note? = null): String {
        val stem = note.relativePath.replace(Regex("\\.[^.]+$"), "")
        val alias = note.workspaceAlias?.trim()?.lowercase()?.ifEmpty { null }
        val sourceAlias = sourceNote?.workspaceAlias?.trim()?.lowercase()?.ifEmpty { null }
        if (alias == null || alias == sourceAlias) return stem
        val stripped = if (stem.lowercase().startsWith("$alias/")) stem.drop(alias.length + 1) else stem
        return "$alias/$stripped"
    }

    fun formatQuotedRef(target: String): String = "[[$target]]"
}
