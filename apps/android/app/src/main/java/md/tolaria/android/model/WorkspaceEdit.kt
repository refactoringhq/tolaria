package md.tolaria.android.model

enum class MoveDirection { UP, DOWN }

enum class PrimaryListTarget { INBOX, ALL_NOTES }

/**
 * All 38 workspace mutation operations (W01–W38) matching apps/mobile/src/workspace/mobileWorkspaceEditing.types.ts.
 */
sealed interface WorkspaceEdit {
    // W01–W04: Hydration & raw content updates
    data class HydrateNoteContent(val noteId: String, val rawContent: String, val refresh: Boolean = false) : WorkspaceEdit
    data class HydrateTextFileContent(val noteId: String, val rawContent: String, val refresh: Boolean = false) : WorkspaceEdit
    data class UpdateNoteContent(val noteId: String, val content: String) : WorkspaceEdit
    data class UpdateTextFileContent(val noteId: String, val content: String) : WorkspaceEdit

    // W05–W08: Note lifecycle & type
    data class CreateNote(val title: String, val defaults: CreateNoteDefaults = CreateNoteDefaults()) : WorkspaceEdit
    data class DeleteNote(val noteId: String) : WorkspaceEdit
    data class RestoreNote(val note: Note, val index: Int? = null) : WorkspaceEdit
    data class ChangeNoteType(val noteId: String, val typeName: String) : WorkspaceEdit

    // W09–W11: Properties & display modes
    data class UpdateProperty(val noteId: String, val key: String, val value: PropertyValue) : WorkspaceEdit
    data class DeleteProperty(val noteId: String, val key: String) : WorkspaceEdit
    data class UpdatePropertyDisplayMode(val key: String, val mode: PropertyDisplayMode?) : WorkspaceEdit

    // W12–W14: Relationships
    data class AddRelationship(
        val noteId: String,
        val key: String,
        val targetTitle: String,
        val targetRef: String? = null,
    ) : WorkspaceEdit
    data class CreateRelationshipTarget(
        val sourceNoteId: String,
        val key: String,
        val targetTitle: String,
        val targetRef: String? = null,
        val defaults: CreateNoteDefaults = CreateNoteDefaults(),
    ) : WorkspaceEdit
    data class RemoveRelationship(val noteId: String, val key: String, val ref: String) : WorkspaceEdit

    // W15–W16: Note paths
    data class RenameNoteFile(val noteId: String, val filenameStem: String) : WorkspaceEdit
    data class MoveNoteToFolder(val noteId: String, val folderPath: String) : WorkspaceEdit

    // W17–W21: Flags & bulk
    data class ToggleFavorite(val noteId: String) : WorkspaceEdit
    data class MoveFavorite(val noteId: String, val direction: MoveDirection) : WorkspaceEdit
    data class SetArchived(val noteId: String, val archived: Boolean) : WorkspaceEdit
    data class SetOrganized(val noteId: String, val organized: Boolean) : WorkspaceEdit
    data class BulkEdit(val edits: List<WorkspaceEdit>) : WorkspaceEdit

    // W22–W25: Folders
    data class CreateFolder(val name: String, val parentPath: String? = null) : WorkspaceEdit
    data class RenameFolder(val folderPath: String, val name: String) : WorkspaceEdit
    data class DeleteFolder(val folderPath: String) : WorkspaceEdit
    data class RestoreFolder(val path: String) : WorkspaceEdit

    // W26–W31: Type definitions
    data class CreateTypeDefinition(val typeName: String) : WorkspaceEdit
    data class UpdateTypeDefinition(val typeName: String, val patch: TypeDefinitionPatch) : WorkspaceEdit
    data class RenameTypeDefinition(val typeName: String, val nextTypeName: String) : WorkspaceEdit
    data class MoveTypeSection(val typeName: String, val direction: MoveDirection) : WorkspaceEdit
    data class DeleteTypeDefinition(val typeName: String) : WorkspaceEdit
    data class RestoreTypeDefinition(val typeName: String, val definition: TypeDefinition) : WorkspaceEdit

    // W32–W36: Saved views
    data class CreateView(val definition: SavedViewDefinition) : WorkspaceEdit
    data class UpdateView(val viewId: String, val definition: SavedViewDefinition) : WorkspaceEdit
    data class MoveView(val viewId: String, val direction: MoveDirection) : WorkspaceEdit
    data class DeleteView(val viewId: String) : WorkspaceEdit
    data class RestoreView(val view: SavedView, val index: Int? = null) : WorkspaceEdit

    // W37–W38: Vault config
    data class UpdatePrimaryNoteListProperties(
        val target: PrimaryListTarget,
        val listPropertiesDisplay: List<String>,
        val allNotesFileVisibility: AllNotesFileVisibility? = null,
    ) : WorkspaceEdit
    data class SetDefaultNoteWidth(val mode: NoteWidth) : WorkspaceEdit
}

sealed interface WorkspaceWrite {
    data class CreateNote(val path: String, val content: String) : WorkspaceWrite
    data class SaveNote(val path: String, val content: String) : WorkspaceWrite
    data class DeleteNote(val path: String) : WorkspaceWrite
    data class MoveNote(val path: String, val toPath: String) : WorkspaceWrite
    data class CreateFolder(val path: String) : WorkspaceWrite
    data class RenameFolder(val path: String, val toPath: String) : WorkspaceWrite
    data class DeleteFolder(val path: String) : WorkspaceWrite
    data class SaveView(val path: String, val content: String) : WorkspaceWrite
    data class DeleteView(val path: String) : WorkspaceWrite
    data class SaveVaultConfig(val config: VaultConfig) : WorkspaceWrite
}

data class WorkspaceEditResult(
    val snapshot: WorkspaceSnapshot,
    val writes: List<WorkspaceWrite>,
    val inverseEdit: WorkspaceEdit? = null,
    val createdNoteId: String? = null,
    val error: String? = null,
)
