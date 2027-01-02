package md.tolaria.android.core.library

import md.tolaria.android.model.KanbanPresentation
import md.tolaria.android.model.Note
import md.tolaria.android.model.WorkspaceSnapshot
import org.snakeyaml.engine.v2.api.Load
import org.snakeyaml.engine.v2.api.LoadSettings
import java.util.Base64

data class KanbanColumn(
    val value: String,
    val displayTitle: String,
    val notes: List<Note>,
    val isCollapsed: Boolean = false,
)

/**
 * Read-only Kanban layout resolver and grouping engine matching desktop `layouts/<key>.yml`
 * UTF-8 URL-safe base64 without padding (L46, L47, ADR 0320).
 */
object KanbanEngine {
    private val layoutFileRegex = Regex("^layouts/[A-Za-z0-9_-]+\\.yml$")

    fun isLayoutFile(relativePath: String): Boolean = layoutFileRegex.matches(relativePath)

    fun encodeCollectionKey(collectionKey: String): String =
        Base64.getUrlEncoder().withoutPadding()
            .encodeToString(collectionKey.toByteArray(Charsets.UTF_8))

    fun parseLayoutFile(relativePath: String, content: String): Pair<String, KanbanPresentation>? {
        if (!isLayoutFile(relativePath) || content.length > 32_768) return null
        val loaded = runCatching {
            val settings = LoadSettings.builder().setMaxAliasesForCollections(16).build()
            Load(settings).loadFromString(content)
        }.getOrNull() as? Map<*, *> ?: return null

        val collection = (loaded["collection"] as? String)?.trim()?.ifEmpty { null } ?: return null
        val stem = relativePath.removePrefix("layouts/").removeSuffix(".yml")
        if (stem != encodeCollectionKey(collection)) return null
        val presentation = parsePresentation(loaded["presentation"]) ?: return null
        return collection to presentation
    }

    fun parsePresentation(raw: Any?): KanbanPresentation? {
        val map = raw as? Map<*, *> ?: return null
        val type = map["type"]?.toString()?.trim()?.lowercase()
        if (type != "kanban") return null
        return KanbanPresentation(
            groupBy = map["groupBy"]?.toString()?.trim()?.ifEmpty { null } ?: "status",
            properties = stringList(map["properties"]),
            columnOrder = stringList(map["columnOrder"]),
            collapsedColumns = stringList(map["collapsedColumns"]),
            hiddenColumns = stringList(map["hiddenColumns"]),
            showEmptyColumns = map["showEmptyColumns"] == true,
        )
    }

    fun presentationForScope(snapshot: WorkspaceSnapshot, scope: CollectionScope): KanbanPresentation? {
        if (scope is CollectionScope.SavedViewScope) {
            snapshot.views.firstOrNull { it.id == scope.viewId }?.definition?.kanban?.let { return it }
            val filename = snapshot.views.firstOrNull { it.id == scope.viewId }?.filename
            if (filename != null) snapshot.layouts["view:$filename"]?.let { return it }
            return null
        }
        val key = when (scope) {
            CollectionScope.Inbox -> "builtin:inbox"
            CollectionScope.AllNotes -> "builtin:all"
            CollectionScope.Archive -> "builtin:archived"
            CollectionScope.Trash -> "builtin:trash"
            CollectionScope.Favorites -> "builtin:favorites"
            is CollectionScope.TypeScope -> "type:${scope.typeName}"
            is CollectionScope.FolderScope -> "folder:${scope.folderPath}"
            is CollectionScope.NeighborhoodScope -> "neighborhood:${scope.sourceNoteId}"
            is CollectionScope.SavedViewScope -> return null
        }
        return snapshot.layouts[key]
    }

    fun buildColumns(notes: List<Note>, presentation: KanbanPresentation): List<KanbanColumn> {
        val groupProp = presentation.groupBy.ifBlank { "status" }
        val grouped = LinkedHashMap<String, MutableList<Note>>()
        for (note in notes) {
            val groupValue = groupValueForNote(note, groupProp)
            grouped.getOrPut(groupValue) { mutableListOf() }.add(note)
        }
        val allValues = linkedSetOf<String>()
        allValues.addAll(grouped.keys)
        if (presentation.showEmptyColumns) {
            allValues.addAll(presentation.columnOrder)
        }
        allValues.add("")

        val savedOrder = presentation.columnOrder.filter { it in allValues }
        val placed = savedOrder.toSet()
        val remaining = allValues.filter { it.isNotEmpty() && it !in placed }.sortedWith(String.CASE_INSENSITIVE_ORDER)
        val ordered = buildList {
            addAll(savedOrder)
            addAll(remaining)
            if ("" !in placed && (grouped[""]?.isNotEmpty() == true || presentation.showEmptyColumns)) {
                add("")
            }
        }
        val hidden = presentation.hiddenColumns.toSet()
        val collapsed = presentation.collapsedColumns.toSet()
        return ordered
            .filterNot { it in hidden }
            .filter { grouped[it]?.isNotEmpty() == true || presentation.showEmptyColumns }
            .map { value ->
                KanbanColumn(
                    value = value,
                    displayTitle = value.ifEmpty { "No ${groupProp.replaceFirstChar { c -> c.uppercase() }}" },
                    notes = grouped[value].orEmpty(),
                    isCollapsed = value in collapsed,
                )
            }
    }

    fun groupValueForNote(note: Note, property: String): String {
        if (property.equals("status", ignoreCase = true)) return note.status.trim()
        if (property.equals("type", ignoreCase = true)) return note.type.trim()
        val prop = note.properties.firstOrNull { it.key.equals(property, ignoreCase = true) }?.value ?: return ""
        return prop.asDisplayText().trim()
    }

    private fun stringList(raw: Any?): List<String> =
        (raw as? List<*>)?.mapNotNull { it?.toString()?.trim()?.ifEmpty { null } }.orEmpty()
}
