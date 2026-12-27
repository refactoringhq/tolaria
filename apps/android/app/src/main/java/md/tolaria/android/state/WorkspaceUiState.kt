package md.tolaria.android.state

import md.tolaria.android.core.git.CloneProgress
import md.tolaria.android.core.library.CollectionScope
import md.tolaria.android.core.library.ScopeArchiveFilter
import md.tolaria.android.core.markdown.FindOptions
import md.tolaria.android.model.AppSettings
import md.tolaria.android.model.GitConflictReview
import md.tolaria.android.model.GitHubDeviceCode
import md.tolaria.android.model.GitHubRepository
import md.tolaria.android.model.GitHubSession
import md.tolaria.android.model.ManagedVaultCatalog
import md.tolaria.android.model.Note
import md.tolaria.android.model.UpdateDiagnostics
import md.tolaria.android.model.VaultRemovalImpact
import md.tolaria.android.model.VaultSyncRecord
import md.tolaria.android.model.WorkspaceSnapshot

enum class EditorViewMode { RICH, READ, RAW }

enum class TabletPaneMode { ALL_PANES, LIST_AND_EDITOR, EDITOR_ONLY }

sealed interface ActiveOverlay {
    data object None : ActiveOverlay
    data object CommandPalette : ActiveOverlay
    data object VaultSwitcher : ActiveOverlay
    data object VaultManager : ActiveOverlay
    data object AddVault : ActiveOverlay
    data object GitHubSignIn : ActiveOverlay
    data object GitHubRepos : ActiveOverlay
    data object SyncStatus : ActiveOverlay
    data object CommitAndSync : ActiveOverlay
    data class ConflictReview(val review: GitConflictReview) : ActiveOverlay
    data object Settings : ActiveOverlay
    data object Outline : ActiveOverlay
    data object CustomizeList : ActiveOverlay
    data class ViewEditor(val editingViewId: String? = null) : ActiveOverlay
    data class TypeEditor(val editingTypeName: String? = null) : ActiveOverlay
    data class FolderCreate(val parentPath: String? = null) : ActiveOverlay
    data class FolderRename(val folderPath: String) : ActiveOverlay
    data class RenameNote(val noteId: String) : ActiveOverlay
    data class MoveNote(val noteId: String) : ActiveOverlay
    data class SourceBlockEditor(val blockKey: String) : ActiveOverlay
    data class TableEditor(val tableKey: String) : ActiveOverlay
    data class WhiteboardEditor(val boardKey: String) : ActiveOverlay
    data class RemoveVaultConfirm(val impact: VaultRemovalImpact) : ActiveOverlay
    data class RenameVault(val vaultId: String) : ActiveOverlay
}

data class SnackbarFeedback(
    val id: Long = System.currentTimeMillis(),
    val message: String,
    val actionLabel: String? = null,
    val onAction: (() -> Unit)? = null,
)

data class EditorSessionState(
    val noteId: String? = null,
    val draftText: String = "",
    val isDirty: Boolean = false,
    val isEditing: Boolean = false,
    val mode: EditorViewMode = EditorViewMode.RICH,
    val isFrozenForSync: Boolean = false,
    val findBarOpen: Boolean = false,
    val findReplaceExpanded: Boolean = false,
    val findQuery: String = "",
    val replaceQuery: String = "",
    val findOptions: FindOptions = FindOptions(),
    val activeFindIndex: Int = 0,
    val selectionStart: Int = 0,
    val selectionEnd: Int = 0,
    val activeToolbarTray: String? = null,
    val scrollToLine: Int? = null,
    val collapsedHeadings: Set<String> = emptySet(),
    val revision: Long = 0L,
)

data class WorkspaceUiState(
    val isLoading: Boolean = true,
    val startupError: String? = null,
    val catalog: ManagedVaultCatalog = ManagedVaultCatalog(),
    val snapshot: WorkspaceSnapshot? = null,
    val settings: AppSettings = AppSettings(),
    val syncRecord: VaultSyncRecord = VaultSyncRecord(),
    val activeScope: CollectionScope = CollectionScope.Inbox,
    val scopeArchiveFilter: ScopeArchiveFilter = ScopeArchiveFilter.OPEN,
    val sortSpec: String = "modified:desc",
    val forceKanban: Boolean? = null,
    val phoneEditorOpen: Boolean = false,
    val tabletPaneMode: TabletPaneMode = TabletPaneMode.ALL_PANES,
    val inspectorOpen: Boolean = false,
    val priorLeftPaneBeforeInspector: TabletPaneMode? = null,
    val drawerOpen: Boolean = false,
    val isSearching: Boolean = false,
    val searchAllVault: Boolean = true,
    val searchQuery: String = "",
    val searchFilterChips: Set<String> = emptySet(),
    val recentSearches: List<String> = emptyList(),
    val recentNoteIds: List<String> = emptyList(),
    val bulkSelectedIds: Set<String> = emptySet(),
    val showHiddenTypes: Boolean = false,
    val collapsedDrawerSections: Set<String> = emptySet(),
    val expandedFolders: Set<String> = emptySet(),
    val editor: EditorSessionState = EditorSessionState(),
    val canGoBack: Boolean = false,
    val canGoForward: Boolean = false,
    val canRetraceLinkTrail: Boolean = false,
    val linkTrailPreviousTitle: String? = null,
    val canUndo: Boolean = false,
    val canRedo: Boolean = false,
    val overlay: ActiveOverlay = ActiveOverlay.None,
    val overlayStack: List<ActiveOverlay> = emptyList(),
    val pendingConflictReview: GitConflictReview? = null,
    val githubSession: GitHubSession? = null,
    val githubDeviceCode: GitHubDeviceCode? = null,
    val githubRepos: List<GitHubRepository> = emptyList(),
    val githubReposLoaded: Boolean = false,
    val githubInstallationsCount: Int = 0,
    val githubLoading: Boolean = false,
    val githubError: String? = null,
    val cloneError: String? = null,
    val cloneProgress: CloneProgress? = null,
    val isSyncing: Boolean = false,
    val updateDiagnostics: UpdateDiagnostics? = null,
    val snackbar: SnackbarFeedback? = null,
) {
    val selectedNote: Note?
        get() = snapshot?.noteById(editor.noteId ?: snapshot.selectedNoteId)

    val isBulkSelecting: Boolean
        get() = bulkSelectedIds.isNotEmpty()
}
