package md.tolaria.android.core.library

import md.tolaria.android.core.markdown.WikilinkResolver
import md.tolaria.android.model.Note
import md.tolaria.android.model.NoteRelationship
import md.tolaria.android.model.PropertyDisplayMode
import md.tolaria.android.model.RelationshipKind
import md.tolaria.android.model.TypeDefinition

enum class NeighborhoodGroupSource { INSTANCES, DIRECT, INVERSE, BACKLINKS }

data class NeighborhoodGroup(
    val id: String,
    val label: String,
    val notes: List<Note>,
    val source: NeighborhoodGroupSource,
)

data class NoteNeighborhood(
    val source: Note,
    val groups: List<NeighborhoodGroup>,
)

/**
 * Builds Neighborhood and Inspector reference groups with exact desktop/mobile ordering:
 * Instances -> Direct relationships -> Inverse relationships (Children, Events, Referenced by, <- Custom) -> Backlinks
 * (L22, P05).
 */
object NeighborhoodBuilder {
    private val preferredInverseOrder = listOf("Children", "Events", "Referenced by")

    fun build(source: Note, allNotes: List<Note>): NoteNeighborhood {
        val groups = buildList {
            addAll(instanceGroups(source, allNotes))
            addAll(directGroups(source, allNotes))
            addAll(inverseGroups(source, allNotes))
            addAll(backlinkGroups(source, allNotes))
        }
        return NoteNeighborhood(source = source, groups = groups)
    }

    fun inspectorReferenceGroups(source: Note, allNotes: List<Note>): List<NeighborhoodGroup> =
        buildList {
            addAll(instanceGroups(source, allNotes))
            addAll(inverseGroups(source, allNotes))
            addAll(backlinkGroups(source, allNotes))
        }

    fun filter(
        neighborhood: NoteNeighborhood,
        query: String,
        displayKeys: List<String> = emptyList(),
        typeDefinitions: Map<String, TypeDefinition> = emptyMap(),
        displayModes: Map<String, PropertyDisplayMode> = emptyMap(),
    ): NoteNeighborhood {
        val norm = WikilinkResolver.normalizeSearchText(query)
        if (norm.isEmpty()) return neighborhood
        val filtered = neighborhood.groups.mapNotNull { group ->
            val kept = group.notes.filter {
                NoteLibraryEngine.matchesScopedFilter(it, norm, displayKeys, typeDefinitions, displayModes)
            }
            if (kept.isEmpty()) null else group.copy(notes = kept)
        }
        return neighborhood.copy(groups = filtered)
    }

    fun flatten(neighborhood: NoteNeighborhood): List<Note> =
        listOf(neighborhood.source) + neighborhood.groups.flatMap { it.notes }

    private fun instanceGroups(source: Note, allNotes: List<Note>): List<NeighborhoodGroup> {
        if (!source.type.equals("Type", ignoreCase = true)) return emptyList()
        val instances = allNotes.filter {
            it.id != source.id && !it.archived && NoteLibraryEngine.canonicalTypeMatches(it.type, source.title)
        }
        return listOfNotNull(makeGroup("Instances", instances, NeighborhoodGroupSource.INSTANCES, source.id))
    }

    private fun directGroups(source: Note, allNotes: List<Note>): List<NeighborhoodGroup> {
        val byId = allNotes.associateBy { it.id }
        return source.relationships
            .filter { !it.key.equals("type", ignoreCase = true) }
            .sortedBy { it.key.lowercase() }
            .mapNotNull { rel ->
                val resolved = rel.values.mapNotNull { v ->
                    v.id?.let { byId[it] } ?: WikilinkResolver.resolveNote(allNotes, v.ref?.let { WikilinkResolver.parseSingle(it)?.target } ?: v.title)
                }
                makeGroup(rel.label, resolved, NeighborhoodGroupSource.DIRECT, source.id)
            }
    }

    private fun inverseGroups(source: Note, allNotes: List<Note>): List<NeighborhoodGroup> {
        val targets = sourceMatchTargets(source)
        val buckets = LinkedHashMap<String, MutableList<Note>>()
        for (note in allNotes) {
            if (note.id == source.id) continue
            for (rel in note.relationships) {
                if (rel.key.equals("type", ignoreCase = true)) continue
                val matches = rel.values.any { rv ->
                    rv.id == source.id ||
                        (rv.ref != null && targetMatches(rv.ref, targets)) ||
                        rv.title.equals(source.title, ignoreCase = true)
                }
                if (matches) {
                    val label = inverseLabel(rel, note)
                    buckets.getOrPut(label) { mutableListOf() }.add(note)
                }
            }
        }
        val orderedLabels = preferredInverseOrder.filter { it in buckets.keys } +
            buckets.keys.filter { it !in preferredInverseOrder }.sortedWith(String.CASE_INSENSITIVE_ORDER)
        return orderedLabels.mapNotNull { label ->
            makeGroup(label, buckets[label].orEmpty(), NeighborhoodGroupSource.INVERSE, source.id)
        }
    }

    private fun backlinkGroups(source: Note, allNotes: List<Note>): List<NeighborhoodGroup> {
        val targets = sourceMatchTargets(source)
        val backlinks = allNotes.filter { note ->
            note.id != source.id && note.outgoingLinks.any { targetMatches(it, targets) }
        }
        return listOfNotNull(makeGroup("Backlinks", backlinks, NeighborhoodGroupSource.BACKLINKS, source.id))
    }

    private fun inverseLabel(rel: NoteRelationship, referencingNote: Note): String = when (rel.kind) {
        RelationshipKind.BELONGS_TO -> if (referencingNote.type.equals("Event", ignoreCase = true)) "Events" else "Children"
        RelationshipKind.RELATED_TO -> if (referencingNote.type.equals("Event", ignoreCase = true)) "Events" else "Referenced by"
        else -> "← ${rel.label}"
    }

    private fun makeGroup(
        label: String,
        candidates: List<Note>,
        source: NeighborhoodGroupSource,
        excludeId: String,
    ): NeighborhoodGroup? {
        val deduped = candidates.filter { it.id != excludeId }
            .distinctBy { it.id }
            .sortedByDescending { it.modifiedAt ?: 0L }
        if (deduped.isEmpty()) return null
        val id = label.lowercase().replace(Regex("[^a-z0-9]+"), "-").trim('-')
        return NeighborhoodGroup(id = id, label = label, notes = deduped, source = source)
    }

    private fun sourceMatchTargets(note: Note): Set<String> {
        val path = note.relativePath
        val stem = path.removeSuffix(".md")
        val fileStem = note.filename.substringBeforeLast('.')
        val segments = stem.split('/').filter { it.isNotEmpty() }
        val suffixes = segments.indices.map { i -> segments.drop(i).joinToString("/") }
        val base = (listOf(note.title, fileStem, stem) + note.aliases + suffixes).filter { it.isNotBlank() }
        val wsAlias = note.workspaceAlias?.trim()?.ifEmpty { null }
        val withAlias = if (wsAlias != null) base.map { "$wsAlias/$it" } else emptyList()
        return (base + withAlias).map { WikilinkResolver.normalizeTarget(it) }.filter { it.isNotEmpty() }.toSet()
    }

    private fun targetMatches(rawTarget: String, sourceTargets: Set<String>): Boolean {
        val unwrapped = WikilinkResolver.parseSingle(rawTarget)?.target ?: rawTarget
        val normalized = WikilinkResolver.normalizeTarget(unwrapped)
        if (normalized in sourceTargets) return true
        val last = normalized.substringAfterLast('/')
        return last.isNotEmpty() && last in sourceTargets
    }
}
