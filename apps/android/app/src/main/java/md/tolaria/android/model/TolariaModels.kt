package md.tolaria.android.model

import kotlinx.serialization.Serializable

enum class Tone {
    BLUE, GRAY, GREEN, ORANGE, PURPLE, RED, YELLOW, TEAL, PINK;

    companion object {
        fun fromString(raw: String?): Tone = when (raw?.trim()?.lowercase()) {
            "blue", "#155dff", "#3b82f6" -> BLUE
            "green", "#007f49", "#38a169" -> GREEN
            "orange", "#d9730d", "#f59e0b" -> ORANGE
            "purple", "#805ad5" -> PURPLE
            "red", "#e53e3e", "#d4202b" -> RED
            "yellow", "#d69e2e" -> YELLOW
            "teal", "#319795", "#14b8a6" -> TEAL
            "pink", "#d53f8c" -> PINK
            else -> GRAY
        }
    }
}

enum class NoteWidth { NORMAL, WIDE }

enum class FileKind { MARKDOWN, TEXT, BINARY }

enum class PropertyDisplayMode(val wireName: String) {
    TEXT("text"),
    NUMBER("number"),
    DATE("date"),
    BOOLEAN("boolean"),
    STATUS("status"),
    URL("url"),
    TAGS("tags"),
    COLOR("color");

    companion object {
        fun fromWire(raw: String?): PropertyDisplayMode? =
            entries.firstOrNull { it.wireName.equals(raw?.trim(), ignoreCase = true) }
    }
}

enum class PropertyValueKind(val label: String) {
    STRING("Text"),
    NUMBER("Number"),
    DATE("Date"),
    BOOLEAN("Boolean"),
    STATUS("Status"),
    URL("URL"),
    LIST("List"),
    COLOR("Color");

    fun toDisplayMode(): PropertyDisplayMode? = when (this) {
        STRING -> null
        LIST -> PropertyDisplayMode.TAGS
        NUMBER -> PropertyDisplayMode.NUMBER
        DATE -> PropertyDisplayMode.DATE
        BOOLEAN -> PropertyDisplayMode.BOOLEAN
        STATUS -> PropertyDisplayMode.STATUS
        URL -> PropertyDisplayMode.URL
        COLOR -> PropertyDisplayMode.COLOR
    }
}

sealed interface PropertyValue {
    data class Text(val value: String) : PropertyValue
    data class NumberVal(val value: Double) : PropertyValue
    data class BoolVal(val value: Boolean) : PropertyValue
    data class ListVal(val values: List<String>) : PropertyValue

    fun asDisplayText(): String = when (this) {
        is Text -> value
        is NumberVal -> if (value == value.toLong().toDouble()) value.toLong().toString() else value.toString()
        is BoolVal -> if (value) "Yes" else "No"
        is ListVal -> values.joinToString(", ")
    }

    fun asFormText(): String = when (this) {
        is Text -> value
        is NumberVal -> if (value == value.toLong().toDouble()) value.toLong().toString() else value.toString()
        is BoolVal -> if (value) "true" else "false"
        is ListVal -> values.joinToString(", ")
    }
}

data class NoteProperty(
    val key: String,
    val label: String,
    val value: PropertyValue,
)

enum class RelationshipKind { BELONGS_TO, HAS, RELATED_TO, CUSTOM }

data class RelationshipValue(
    val id: String? = null,
    val ref: String? = null,
    val title: String,
    val type: String = "Note",
    val typeTone: Tone = Tone.GRAY,
)

data class NoteRelationship(
    val kind: RelationshipKind,
    val key: String,
    val label: String,
    val values: List<RelationshipValue>,
)

data class Note(
    val id: String,
    val path: String = id,
    val title: String,
    val type: String = "Note",
    val typeTone: Tone = Tone.GRAY,
    val status: String = "",
    val snippet: String = "",
    val tags: List<String> = emptyList(),
    val aliases: List<String> = emptyList(),
    val favorite: Boolean = false,
    val favoriteIndex: Int? = null,
    val archived: Boolean = false,
    val organized: Boolean = false,
    val icon: String? = null,
    val noteWidth: NoteWidth? = null,
    val fileKind: FileKind = FileKind.MARKDOWN,
    val isSpreadsheet: Boolean = false,
    val frontmatterMalformed: Boolean = false,
    val hasFrontmatter: Boolean = false,
    val properties: List<NoteProperty> = emptyList(),
    val relationships: List<NoteRelationship> = emptyList(),
    val outgoingLinks: List<String> = emptyList(),
    val links: Int = 0,
    val createdAt: Long? = null,
    val modifiedAt: Long? = null,
    val workspace: String = "Tolaria Vault",
    val workspaceAlias: String? = null,
    val rawContent: String? = null,
    val thumbnailPath: String? = null,
) {
    val relativePath: String get() = path.ifBlank { id }
    val filename: String get() = relativePath.substringAfterLast('/')
    val folderPath: String get() = relativePath.substringBeforeLast('/', "")
    val isMarkdown: Boolean get() = fileKind == FileKind.MARKDOWN
}

data class TypeDefinition(
    val name: String,
    val path: String,
    val label: String? = null,
    val icon: String? = null,
    val color: String? = null,
    val tone: Tone? = null,
    val order: Int? = null,
    val sort: String? = null,
    val view: String? = null,
    val visible: Boolean = true,
    val template: String? = null,
    val listPropertiesDisplay: List<String> = emptyList(),
    val properties: Map<String, PropertyValue> = emptyMap(),
    val relationships: Map<String, List<String>> = emptyMap(),
    val rawContent: String? = null,
)

data class TypeDefinitionPatch(
    val label: String? = null,
    val clearLabel: Boolean = false,
    val icon: String? = null,
    val clearIcon: Boolean = false,
    val color: String? = null,
    val clearColor: Boolean = false,
    val order: Int? = null,
    val sort: String? = null,
    val clearSort: Boolean = false,
    val view: String? = null,
    val visible: Boolean? = null,
    val template: String? = null,
    val clearTemplate: Boolean = false,
    val listPropertiesDisplay: List<String>? = null,
    val properties: Map<String, PropertyValue>? = null,
    val relationships: Map<String, List<String>>? = null,
)

enum class FilterOp(val wireName: String, val label: String, val needsValue: Boolean = true) {
    EQUALS("equals", "Equals"),
    NOT_EQUALS("not_equals", "Does not equal"),
    CONTAINS("contains", "Contains"),
    NOT_CONTAINS("not_contains", "Does not contain"),
    ANY_OF("any_of", "Is any of"),
    NONE_OF("none_of", "Is none of"),
    IS_EMPTY("is_empty", "Is empty", false),
    IS_NOT_EMPTY("is_not_empty", "Is not empty", false),
    BEFORE("before", "Before"),
    AFTER("after", "After");

    companion object {
        fun fromWire(raw: String?): FilterOp =
            entries.firstOrNull { it.wireName.equals(raw?.trim(), ignoreCase = true) } ?: EQUALS
    }
}

sealed interface FilterNode

data class FilterCondition(
    val field: String,
    val op: FilterOp,
    val value: Any? = null,
    val regex: Boolean = false,
) : FilterNode

data class FilterGroup(
    val matchAll: Boolean = true,
    val nodes: List<FilterNode> = emptyList(),
) : FilterNode

data class KanbanPresentation(
    val groupBy: String = "status",
    val properties: List<String> = emptyList(),
    val columnOrder: List<String> = emptyList(),
    val collapsedColumns: List<String> = emptyList(),
    val hiddenColumns: List<String> = emptyList(),
    val showEmptyColumns: Boolean = false,
)

data class SavedViewDefinition(
    val name: String,
    val icon: String? = null,
    val color: String? = null,
    val sort: String = "modified:desc",
    val order: Int? = null,
    val listPropertiesDisplay: List<String> = emptyList(),
    val filters: FilterGroup = FilterGroup(matchAll = true, nodes = emptyList()),
    val kanban: KanbanPresentation? = null,
)

data class SavedView(
    val id: String,
    val filename: String,
    val definition: SavedViewDefinition,
    val relativePath: String = "views/$filename",
)

@Serializable
data class AllNotesFileVisibility(
    val images: Boolean = false,
    val pdfs: Boolean = false,
    val unsupported: Boolean = false,
)

@Serializable
data class PrimaryNoteListConfig(
    val noteListProperties: List<String>? = null,
    val explicitOrganization: Boolean? = null,
    val fileVisibility: AllNotesFileVisibility? = null,
)

@Serializable
data class VaultConfig(
    val inbox: PrimaryNoteListConfig? = null,
    val allNotes: PrimaryNoteListConfig? = null,
    val defaultNoteWidth: String? = null,
    val propertyDisplayModes: Map<String, String>? = null,
) {
    fun resolvedDefaultNoteWidth(): NoteWidth =
        if (defaultNoteWidth.equals("wide", ignoreCase = true)) NoteWidth.WIDE else NoteWidth.NORMAL

    fun resolvedFileVisibility(): AllNotesFileVisibility =
        allNotes?.fileVisibility ?: AllNotesFileVisibility()

    fun resolvedDisplayModes(): Map<String, PropertyDisplayMode> =
        propertyDisplayModes.orEmpty().mapNotNull { (k, v) ->
            PropertyDisplayMode.fromWire(v)?.let { k to it }
        }.toMap()
}

data class CreateNoteDefaults(
    val type: String? = null,
    val status: String? = null,
    val folderPath: String? = null,
    val tags: List<String> = emptyList(),
    val template: String? = null,
    val favorite: Boolean? = null,
    val archived: Boolean? = null,
    val organized: Boolean? = null,
    val properties: Map<String, PropertyValue> = emptyMap(),
    val relationships: Map<String, List<String>> = emptyMap(),
)

data class WorkspaceSource(
    val vaultId: String,
    val label: String,
    val alias: String? = null,
    val vaultPath: String,
    val isGit: Boolean = false,
    val repositoryUrl: String? = null,
    val isCachedPreview: Boolean = false,
)

data class WorkspaceSnapshot(
    val source: WorkspaceSource,
    val notes: List<Note> = emptyList(),
    val folderPaths: List<String> = emptyList(),
    val typeDefinitions: Map<String, TypeDefinition> = emptyMap(),
    val views: List<SavedView> = emptyList(),
    val layouts: Map<String, KanbanPresentation> = emptyMap(),
    val vaultConfig: VaultConfig = VaultConfig(),
    val selectedNoteId: String? = null,
) {
    fun noteById(id: String?): Note? = if (id == null) null else notes.firstOrNull { it.id == id || it.path == id }
}
