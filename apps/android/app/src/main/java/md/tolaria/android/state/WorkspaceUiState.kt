package md.tolaria.android.state

import md.tolaria.android.core.git.CloneProgress
import md.tolaria.android.core.library.CollectionScope
import md.tolaria.android.core.library.ScopeArchiveFilter
import md.tolaria.android.core.markdown.FindOptions
import md.tolaria.android.core.storage.NoteRevision
import md.tolaria.android.core.storage.TrashedNote
import md.tolaria.android.model.AppSettings
import md.tolaria.android.model.GitConflictReview
import md.tolaria.android.model.GitHubDeviceCode
import md.tolaria.android.model.GitHubRepository
import md.tolaria.android.model.GitHubSession
import md.tolaria.android.model.LocalAccountState
import md.tolaria.android.model.ManagedVaultCatalog
import md.tolaria.android.model.Note
import md.tolaria.android.model.UpdateDiagnostics
import md.tolaria.android.model.VaultRemovalImpact
import md.tolaria.android.model.VaultSyncRecord
import md.tolaria.android.model.WorkspaceSnapshot

enum class EditorViewMode { RICH, READ, RAW }

enum class TabletPaneMode { ALL_PANES, LIST_AND_EDITOR, EDITOR_ONLY }

data class PublishedLinkState(
    val active: Boolean = false,
    val status: String = "off", // off, active, expired, revoked
    val durationSeconds: Long = 86_400L,
    val expiresAtMs: Long? = null,
    val snapshotTitle: String = "",
    val snapshotBodyMarkdown: String = "",
)

data class ImportedDraftFile(
    val id: String,
    val filename: String,
    val targetStem: String,
    val body: String,
    val selected: Boolean = true,
    val alreadyExists: Boolean = false,
)

sealed interface ActiveOverlay {
    data object None : ActiveOverlay
    data object CommandPalette : ActiveOverlay

    // Onboarding & Tour
    data object Welcome : ActiveOverlay
    data class Tour(val step: Int = 0) : ActiveOverlay
    data object SetupVault : ActiveOverlay

    // Vaults, GitHub, Sync & Storage Recovery
    data object VaultSwitcher : ActiveOverlay
    data object VaultManager : ActiveOverlay
    data object AddVault : ActiveOverlay
    data object GitHubSignIn : ActiveOverlay
    data object GitHubAccessConfig : ActiveOverlay
    data object GitHubRepos : ActiveOverlay
    data class CloneByUrl(val initialUrl: String = "", val initialName: String = "") : ActiveOverlay
    data object SyncStatus : ActiveOverlay
    data object CommitAndSync : ActiveOverlay
    data class ConflictReview(val review: GitConflictReview) : ActiveOverlay
    data class RemoveVaultConfirm(val impact: VaultRemovalImpact) : ActiveOverlay
    data class RenameVault(val vaultId: String) : ActiveOverlay
    data object SyncAndStorageHelp : ActiveOverlay
    data object OfflineChanges : ActiveOverlay
    data object ExportVault : ActiveOverlay
    data class FolderRecovery(val missing: Boolean) : ActiveOverlay
    data object StorageFull : ActiveOverlay
    data object VaultReadError : ActiveOverlay
    data object VaultOpening : ActiveOverlay

    // Settings, Account, Privacy & Help
    data object Settings : ActiveOverlay
    data object WritingAndListSettings : ActiveOverlay
    data object PrivacySettings : ActiveOverlay
    data object DataAndUpdatesSettings : ActiveOverlay
    data object KeyboardShortcuts : ActiveOverlay
    data object HelpAndFeedback : ActiveOverlay
    data object FeedbackDraft : ActiveOverlay
    data object AboutTolaria : ActiveOverlay
    data object Account : ActiveOverlay
    data class AccountAuth(val isSignUp: Boolean) : ActiveOverlay
    data class AccountVerify(val email: String, val name: String, val isSignUp: Boolean) : ActiveOverlay
    data class AccountExpired(val email: String, val name: String, val isSignUp: Boolean) : ActiveOverlay
    data object AccountRecovery : ActiveOverlay
    data object AccountRecoveryKey : ActiveOverlay
    data class AccountReady(val method: String) : ActiveOverlay
    data object AccountProfile : ActiveOverlay
    data object AccountDevices : ActiveOverlay
    data class AccountSignOutDevice(val deviceId: String) : ActiveOverlay
    data object AccountSignOut : ActiveOverlay
    data object AccountDelete : ActiveOverlay

    // Organize, Views, Types, Trash & Checklists
    data object Checklists : ActiveOverlay
    data object CustomizeList : ActiveOverlay
    data class ViewEditor(
        val editingViewId: String? = null,
        val initialQuery: String = "",
        val initialFilterChips: Set<String> = emptySet(),
    ) : ActiveOverlay
    data object ManageTypes : ActiveOverlay
    data class TypeEditor(val editingTypeName: String? = null) : ActiveOverlay
    data class RemoveTypeConfirm(val typeName: String) : ActiveOverlay
    data class BulkEditFields(val selectedField: String? = null) : ActiveOverlay
    data class TrashInspect(val trashedId: String) : ActiveOverlay
    data class TrashPurgeConfirm(val trashedId: String? = null) : ActiveOverlay

    // Files & Attachments
    data object FilesBrowser : ActiveOverlay
    data class FolderContents(val folderPath: String) : ActiveOverlay
    data class FilePreview(val relativePath: String, val fullScreen: Boolean = false) : ActiveOverlay
    data class FileDetails(val noteId: String) : ActiveOverlay
    data object ImportMarkdown : ActiveOverlay
    data object ImportPaused : ActiveOverlay
    data object ImportReview : ActiveOverlay
    data class FolderCreate(val parentPath: String? = null, val moveCurrentNoteAfter: Boolean = false) : ActiveOverlay
    data class FolderRename(val folderPath: String) : ActiveOverlay

    // Note Tools, Editor Sheets, Templates, Capture, History & Sharing
    data class NoteActions(val noteId: String) : ActiveOverlay
    data object CreateFromTemplate : ActiveOverlay
    data class UseTemplate(val templateId: String) : ActiveOverlay
    data class IncomingCapture(
        val initialTitle: String = "",
        val initialText: String = "",
        val isLink: Boolean = false,
    ) : ActiveOverlay
    data class InsertBlock(val prefix: String = "") : ActiveOverlay
    data class LinkNotePicker(val forRelationKey: String? = null) : ActiveOverlay
    data object Outline : ActiveOverlay
    data object AddSectionHeading : ActiveOverlay
    data object FindReplace : ActiveOverlay
    data class CustomProperties(val noteId: String) : ActiveOverlay
    data class EditCustomProperty(val noteId: String, val propKey: String? = null) : ActiveOverlay
    data class Neighborhood(val noteId: String) : ActiveOverlay
    data class AddLinkTarget(val noteId: String) : ActiveOverlay
    data class CreateLinkedNote(val noteId: String, val initialTitle: String = "") : ActiveOverlay
    data class VersionHistory(val noteId: String) : ActiveOverlay
    data class CompareVersion(val noteId: String, val revisionIndex: Int) : ActiveOverlay
    data class ShareCopy(val noteId: String) : ActiveOverlay
    data class PublishLink(val noteId: String) : ActiveOverlay
    data class ReaderPreview(val noteId: String, val showLatest: Boolean = false) : ActiveOverlay
    data class RevokeLinkConfirm(val noteId: String) : ActiveOverlay

    // Incoming Shared Notes ("Shared with me")
    data object SharedWithMe : ActiveOverlay
    data object SharedInvitation : ActiveOverlay
    data object SharedGuestNote : ActiveOverlay
    data object SharedAccessRemoved : ActiveOverlay
    data object SharedAskAccess : ActiveOverlay
    data object SharedLeaveConfirm : ActiveOverlay

    // Direct Note & Block Modals
    data class RenameNote(val noteId: String) : ActiveOverlay
    data class MoveNote(val noteId: String) : ActiveOverlay
    data class SourceBlockEditor(val blockKey: String) : ActiveOverlay
    data class TableEditor(val tableKey: String) : ActiveOverlay
    data class WhiteboardEditor(val boardKey: String) : ActiveOverlay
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
    val scrollRequestId: Long = 0L,
    val collapsedHeadings: Set<String> = emptySet(),
    val revision: Long = 0L,
)

data class WorkspaceUiState(
    val isLoading: Boolean = true,
    val startupError: String? = null,
    val catalog: ManagedVaultCatalog = ManagedVaultCatalog(),
    val snapshot: WorkspaceSnapshot? = null,
    val trashedNotes: List<TrashedNote> = emptyList(),
    val settings: AppSettings = AppSettings(),
    val account: LocalAccountState = LocalAccountState(),
    val syncRecord: VaultSyncRecord = VaultSyncRecord(),
    val activeScope: CollectionScope = CollectionScope.Inbox,
    val scopeArchiveFilter: ScopeArchiveFilter = ScopeArchiveFilter.OPEN,
    val sortSpec: String = "modified:desc",
    val forceKanban: Boolean? = null,
    val selectedPhoneBoardColumn: Int = 0,
    val phoneEditorOpen: Boolean = false,
    val tabletPaneMode: TabletPaneMode = TabletPaneMode.ALL_PANES,
    val tabletListWidthDp: Float? = null,
    val focusMode: Boolean = false,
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
    val showCompletedTasks: Boolean = false,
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
    val noteRevisions: Map<String, List<NoteRevision>> = emptyMap(),
    val publishedLinks: Map<String, PublishedLinkState> = emptyMap(),
    val sharedInviteStatus: String = "pending",
    val feedbackDraft: String = "",
    val pendingImportFiles: List<ImportedDraftFile> = emptyList(),
    val snackbar: SnackbarFeedback? = null,
) {
    val selectedNote: Note?
        get() = snapshot?.noteById(editor.noteId ?: snapshot.selectedNoteId)

    val isBulkSelecting: Boolean
        get() = bulkSelectedIds.isNotEmpty()
}
