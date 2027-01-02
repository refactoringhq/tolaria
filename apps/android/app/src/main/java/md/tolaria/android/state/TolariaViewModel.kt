package md.tolaria.android.state

import android.app.Application
import android.content.Context
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import md.tolaria.android.BuildConfig
import md.tolaria.android.core.git.AutoGitScheduler
import md.tolaria.android.core.git.GitAuthor
import md.tolaria.android.core.git.GitHubAuthClient
import md.tolaria.android.core.git.GitHubSessionStore
import md.tolaria.android.core.git.GitSyncOutcomeKind
import md.tolaria.android.core.git.JGitSyncEngine
import md.tolaria.android.core.library.CollectionScope
import md.tolaria.android.core.library.DeepLinkCodec
import md.tolaria.android.core.library.DeepLinkVaultResolution
import md.tolaria.android.core.library.NavigationDestination
import md.tolaria.android.core.library.NavigationHistory
import md.tolaria.android.core.library.NoteLibraryEngine
import md.tolaria.android.core.library.ParsedDeepLink
import md.tolaria.android.core.library.QuickOpenSessionRecents
import md.tolaria.android.core.library.ScopeArchiveFilter
import md.tolaria.android.core.library.WikilinkTrail
import md.tolaria.android.core.markdown.EditorFindEngine
import md.tolaria.android.core.markdown.FindOptions
import md.tolaria.android.core.markdown.FormatAction
import md.tolaria.android.core.markdown.FrontmatterWriter
import md.tolaria.android.core.markdown.MarkdownFormatting
import md.tolaria.android.core.markdown.MarkdownSourceBlocks
import md.tolaria.android.core.markdown.MarkdownTables
import md.tolaria.android.core.markdown.TableAlignment
import md.tolaria.android.core.markdown.TaskCheckboxEditor
import md.tolaria.android.core.markdown.TextSelectionRange
import md.tolaria.android.core.markdown.TldrawWhiteboards
import md.tolaria.android.core.markdown.WikilinkResolver
import md.tolaria.android.core.storage.AttachmentManager
import md.tolaria.android.core.storage.NoteRevision
import md.tolaria.android.core.storage.SafVaultImporter
import md.tolaria.android.core.storage.SafeAtomicFileStore
import md.tolaria.android.core.storage.SettingsStore
import md.tolaria.android.core.storage.StarterInstallOutcome
import md.tolaria.android.core.storage.StarterVaultInstaller
import md.tolaria.android.core.storage.SyncLedgerStore
import md.tolaria.android.core.storage.TrashStore
import md.tolaria.android.core.storage.TrashedNote
import md.tolaria.android.core.storage.VaultCatalogStore
import md.tolaria.android.core.storage.VaultExporter
import md.tolaria.android.core.storage.VaultFileScanner
import md.tolaria.android.core.storage.WorkspaceSnapshotCache
import md.tolaria.android.core.storage.WriteRecoveryJournal
import md.tolaria.android.core.telemetry.PostHogTelemetryClient
import md.tolaria.android.core.telemetry.SanitizedCrashReporter
import md.tolaria.android.core.telemetry.TelemetryMetadata
import md.tolaria.android.core.telemetry.UpdateDiagnosticsFactory
import md.tolaria.android.core.workspace.PristineDraftGuard
import md.tolaria.android.core.workspace.WorkspaceEngine
import md.tolaria.android.core.workspace.WorkspacePersistenceExecutor
import md.tolaria.android.core.workspace.WorkspacePathRewriter
import md.tolaria.android.core.workspace.WorkspaceUndoHistory
import md.tolaria.android.model.AllNotesFileVisibility
import md.tolaria.android.model.AppSettings
import md.tolaria.android.model.ColorPalettePreset
import md.tolaria.android.model.ConflictChoice
import md.tolaria.android.model.CreateNoteDefaults
import md.tolaria.android.model.EditorFontChoice
import md.tolaria.android.model.FileKind
import md.tolaria.android.model.GitConflictReview
import md.tolaria.android.model.LocalAccountState
import md.tolaria.android.model.ManagedGitVault
import md.tolaria.android.model.ManagedLocalVault
import md.tolaria.android.model.MoveDirection
import md.tolaria.android.model.Note
import md.tolaria.android.model.NoteWidth
import md.tolaria.android.model.PrimaryListTarget
import md.tolaria.android.model.PropertyDisplayMode
import md.tolaria.android.model.PropertyValue
import md.tolaria.android.model.ReleaseChannel
import md.tolaria.android.model.SavedViewDefinition
import md.tolaria.android.model.SyncFailureKind
import md.tolaria.android.model.SyncPhase
import md.tolaria.android.model.ThemeMode
import md.tolaria.android.model.TypeDefinitionPatch
import md.tolaria.android.model.VaultSummary
import md.tolaria.android.model.WorkspaceEdit
import java.io.File
import java.util.UUID

class TolariaViewModel(
    application: Application,
) : AndroidViewModel(application) {
    val appFilesRoot: File = application.filesDir
    private val catalogStore = VaultCatalogStore(appFilesRoot)
    private val settingsStore = SettingsStore(appFilesRoot)
    private val recoveryJournal = WriteRecoveryJournal(appFilesRoot)
    private val syncLedger = SyncLedgerStore(appFilesRoot)
    private val snapshotCache = WorkspaceSnapshotCache(appFilesRoot)
    private val scanner = VaultFileScanner(recoveryJournal)
    private val persistence = WorkspacePersistenceExecutor(recoveryJournal, syncLedger)
    private val starterInstaller = StarterVaultInstaller(appFilesRoot, catalogStore) { rel ->
        application.assets.open(rel).use { it.readBytes() }
    }
    private val safImporter = SafVaultImporter(appFilesRoot, catalogStore)
    private val githubAuth = GitHubAuthClient()
    private val githubSessionStore = GitHubSessionStore(appFilesRoot)
    private val gitEngine = JGitSyncEngine()

    private val navHistory = NavigationHistory()
    private val linkTrail = WikilinkTrail()
    private val undoHistory = WorkspaceUndoHistory()
    private val pristineGuard = PristineDraftGuard()
    private val searchRecents = QuickOpenSessionRecents()

    private val telemetryMeta = TelemetryMetadata(
        platform = "android",
        deviceFamily = if (application.resources.configuration.smallestScreenWidthDp >= 600) "tablet" else "phone",
        version = BuildConfig.VERSION_NAME,
        build = BuildConfig.VERSION_CODE.toString(),
        channel = BuildConfig.RUNNING_CHANNEL,
        distribution = BuildConfig.DISTRIBUTION,
    )
    private val posthog = PostHogTelemetryClient(BuildConfig.POSTHOG_KEY, BuildConfig.POSTHOG_HOST, telemetryMeta)
    private val crashReporter = SanitizedCrashReporter(BuildConfig.SENTRY_DSN, telemetryMeta)

    private val _uiState = MutableStateFlow(WorkspaceUiState())
    val uiState: StateFlow<WorkspaceUiState> = _uiState.asStateFlow()

    private var autosaveJob: Job? = null
    private var githubPollJob: Job? = null
    private var githubReposJob: Job? = null
    private var cloneCancelled: Boolean = false
    private var vaultGeneration: Long = 0L

    private val autoGitScheduler = AutoGitScheduler(
        scope = viewModelScope,
        isEligible = {
            val s = _uiState.value
            val active = s.catalog.activeSummary()
            s.settings.autoGit &&
                active?.isGit == true &&
                !s.isSyncing &&
                !s.editor.isEditing &&
                s.overlay == ActiveOverlay.None &&
                s.pendingConflictReview == null
        },
        runSync = { performSyncInternal(autoCheckpoint = true) },
    )

    init {
        initializeApp()
    }

    fun initializeApp() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, startupError = null) }
            try {
            val loadedSettings = withContext(Dispatchers.IO) { settingsStore.read() }
            posthog.setEnabled(loadedSettings.analytics)
            crashReporter.setEnabled(loadedSettings.crashReporting)
            val session = withContext(Dispatchers.IO) { githubSessionStore.load() }
            withContext(Dispatchers.IO) { syncLedger.load() }

            val diag = UpdateDiagnosticsFactory.create(
                versionName = BuildConfig.VERSION_NAME,
                versionCode = BuildConfig.VERSION_CODE,
                runningChannelRaw = BuildConfig.RUNNING_CHANNEL,
                selectedChannel = loadedSettings.updateChannel,
                distribution = BuildConfig.DISTRIBUTION,
            )
            _uiState.update {
                it.copy(settings = loadedSettings, githubSession = session, updateDiagnostics = diag)
            }

            val catalogResult = withContext(Dispatchers.IO) { runCatching { catalogStore.read() } }
            if (catalogResult.isFailure) {
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        startupError = "Vault catalog could not be read. Retry or add a vault without overwriting existing data.",
                    )
                }
                return@launch
            }
            var catalog = catalogResult.getOrThrow()

            // Fresh offline install seeds pinned Getting Started starter vault automatically (L01, V02)
            if (catalog.allEntries().isEmpty() && !catalogStore.hasPriorCatalog()) {
                val starterResult = withContext(Dispatchers.IO) { runCatching { starterInstaller.prepareStarterVault() } }
                if (starterResult.isFailure) {
                    val err = starterResult.exceptionOrNull()
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            startupError = "Starter vault installation failed: ${err?.javaClass?.simpleName}: ${err?.message}",
                        )
                    }
                    return@launch
                }
                when (val outcome = starterResult.getOrThrow()) {
                    is StarterInstallOutcome.Installed -> {
                        catalog = withContext(Dispatchers.IO) {
                            catalogStore.registerLocalVault(outcome.vault, activate = true)
                        }
                    }
                    is StarterInstallOutcome.RecoveryRequired -> {
                        _uiState.update { it.copy(isLoading = false, startupError = outcome.reason) }
                        return@launch
                    }
                    StarterInstallOutcome.SkippedExistingCatalog -> Unit
                }
            }

            _uiState.update { it.copy(catalog = catalog) }
            val active = catalog.activeSummary()
            if (active != null) {
                openVaultInternal(active)
            } else {
                _uiState.update { it.copy(isLoading = false, snapshot = null) }
            }
            if (loadedSettings.autoGit) autoGitScheduler.startForegroundPolling()
            } catch (t: Throwable) {
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        startupError = "Startup error: ${t.javaClass.simpleName}: ${t.message}",
                    )
                }
            }
        }
    }

    private suspend fun openVaultInternal(vault: VaultSummary) {
        val gen = ++vaultGeneration
        val dir = catalogStore.vaultDirectory(vault)

        // Show cached read-only metadata preview immediately while live disk index runs (L03, V05)
        val cachedPreview = withContext(Dispatchers.IO) { snapshotCache.loadPreview(vault.id) }
        if (cachedPreview != null && gen == vaultGeneration) {
            _uiState.update {
                it.copy(
                    snapshot = cachedPreview,
                    syncRecord = syncLedger.get(vault.id),
                    isLoading = false,
                )
            }
        }

        val scanResult = withContext(Dispatchers.IO) {
            runCatching {
                if (vault.isGit) gitEngine.recoverInterruptedCheckout(dir)
                scanner.scan(dir, vault) to TrashStore.listTrashed(dir)
            }
        }
        if (gen != vaultGeneration) return

        scanResult.onSuccess { (live, trashed) ->
            withContext(Dispatchers.IO) { snapshotCache.save(live) }
            val currentNoteId = _uiState.value.editor.noteId?.takeIf { live.noteById(it) != null }
                ?: live.selectedNoteId
            val activeNote = live.noteById(currentNoteId)
            if (activeNote != null) linkTrail.resetTo(activeNote.id)
            navHistory.record(NavigationDestination(_uiState.value.activeScope, _uiState.value.scopeArchiveFilter, activeNote?.id))

            _uiState.update { state ->
                state.copy(
                    isLoading = false,
                    startupError = null,
                    snapshot = live,
                    trashedNotes = trashed,
                    syncRecord = syncLedger.get(vault.id),
                    editor = if (state.editor.isDirty && state.editor.noteId == activeNote?.id) {
                        state.editor
                    } else {
                        EditorSessionState(
                            noteId = activeNote?.id,
                            draftText = activeNote?.rawContent.orEmpty(),
                        )
                    },
                    canGoBack = navHistory.canGoBack,
                    canGoForward = navHistory.canGoForward,
                    canUndo = undoHistory.canUndo,
                    canRedo = undoHistory.canRedo,
                )
            }
        }.onFailure { err ->
            crashReporter.captureSync(err, "vault-scan")
            _uiState.update {
                it.copy(
                    isLoading = false,
                    startupError = "Unable to open vault ${vault.label}: ${err.message ?: "I/O error"}",
                )
            }
        }
    }

    fun reloadVaultFromDisk() {
        viewModelScope.launch {
            flushEditorNow()
            val active = _uiState.value.catalog.activeSummary() ?: return@launch
            openVaultInternal(active)
            showSnackbar("Vault reloaded")
        }
    }

    // --- Vault Management & Switching ---

    fun switchVault(vaultId: String) {
        viewModelScope.launch {
            if (!flushEditorNow()) {
                showSnackbar("Save failed — keeping current vault open")
                return@launch
            }
            val nextCatalog = withContext(Dispatchers.IO) {
                runCatching { catalogStore.setActiveVault(vaultId) }
            }.getOrElse {
                showSnackbar("Could not switch vault")
                return@launch
            }
            undoHistory.clear()
            navHistory.clear()
            linkTrail.clear()
            pristineGuard.clear()
            _uiState.update {
                it.copy(
                    catalog = nextCatalog,
                    activeScope = CollectionScope.Inbox,
                    phoneEditorOpen = false,
                    inspectorOpen = false,
                    bulkSelectedIds = emptySet(),
                    isSearching = false,
                    searchQuery = "",
                    searchFilterChips = emptySet(),
                    overlay = ActiveOverlay.None,
                    overlayStack = emptyList(),
                    pendingConflictReview = null,
                    editor = EditorSessionState(),
                )
            }
            nextCatalog.activeSummary()?.let { openVaultInternal(it) }
        }
    }

    fun createNewLocalVault(name: String) {
        val clean = name.trim()
        if (clean.isEmpty() || clean.contains('/')) {
            showSnackbar("Enter a valid vault name")
            return
        }
        viewModelScope.launch {
            flushEditorNow()
            val id = "local-${UUID.randomUUID().toString().lowercase().take(12)}"
            val relDir = "Local Vaults/$id"
            val dir = File(appFilesRoot, relDir)
            withContext(Dispatchers.IO) {
                dir.mkdirs()
                SafeAtomicFileStore.writeTextAtomically(
                    File(dir, "welcome.md"),
                    "---\ntype: Note\n---\n\n# $clean\n\nStart capturing notes offline.\n",
                )
            }
            val vault = ManagedLocalVault(
                id = id,
                label = clean,
                directory = relDir,
                alias = VaultCatalogStore.slugifyAlias(clean).ifEmpty { id },
            )
            val nextCatalog = withContext(Dispatchers.IO) { catalogStore.registerLocalVault(vault, activate = true) }
            _uiState.update { it.copy(catalog = nextCatalog, overlay = ActiveOverlay.None, overlayStack = emptyList()) }
            nextCatalog.activeSummary()?.let { openVaultInternal(it) }
            showSnackbar("Created vault $clean")
        }
    }

    fun importSafFolder(context: Context, treeUri: Uri) {
        viewModelScope.launch {
            flushEditorNow()
            val result = withContext(Dispatchers.IO) {
                runCatching { safImporter.importFromTreeUri(context, treeUri) }
            }
            result.onSuccess { imported ->
                val catalog = withContext(Dispatchers.IO) { catalogStore.read() }
                _uiState.update { it.copy(catalog = catalog, overlay = ActiveOverlay.None, overlayStack = emptyList()) }
                catalog.activeSummary()?.let { openVaultInternal(it) }
                showSnackbar("Imported ${imported.label} into app storage")
            }.onFailure { err ->
                showSnackbar("Folder import failed: ${err.message ?: "Permission denied"}")
            }
        }
    }

    fun renameVault(vaultId: String, label: String, alias: String?) {
        viewModelScope.launch {
            val res = withContext(Dispatchers.IO) { runCatching { catalogStore.renameVault(vaultId, label, alias) } }
            res.onSuccess { updated ->
                _uiState.update { it.copy(catalog = updated) }
                popOverlay()
                updated.activeSummary()?.takeIf { it.id == vaultId }?.let { openVaultInternal(it) }
                showSnackbar("Vault updated")
            }.onFailure {
                showSnackbar("Invalid vault name or alias")
            }
        }
    }

    fun requestRemoveVault(vault: VaultSummary) {
        viewModelScope.launch {
            val impact = withContext(Dispatchers.IO) {
                val dir = catalogStore.vaultDirectory(vault)
                val uncommitted = runCatching { if (vault.isGit) gitEngine.uncommittedFileCount(dir) else 0 }.getOrDefault(-1)
                catalogStore.assessRemovalImpact(
                    vault = vault,
                    uncommittedCount = uncommitted.coerceAtLeast(0),
                    statusUncertain = uncommitted < 0,
                )
            }
            pushOverlay(ActiveOverlay.RemoveVaultConfirm(impact))
        }
    }

    fun confirmRemoveVault(vaultId: String, deleteLocalCopy: Boolean) {
        viewModelScope.launch {
            val updated = withContext(Dispatchers.IO) { catalogStore.removeVault(vaultId, deleteLocalCopy) }
            _uiState.update { it.copy(catalog = updated, overlay = ActiveOverlay.None, overlayStack = emptyList()) }
            val active = updated.activeSummary()
            if (active != null) openVaultInternal(active) else _uiState.update { it.copy(snapshot = null, editor = EditorSessionState()) }
            showSnackbar(if (deleteLocalCopy) "Vault and local copy removed" else "Vault removed from list")
        }
    }

    // --- Navigation, Scope, Layout & Deep Links ---

    fun selectScope(scope: CollectionScope) {
        viewModelScope.launch {
            maybeDiscardPristineDraft()
            flushEditorNow()
            navHistory.record(NavigationDestination(scope, ScopeArchiveFilter.OPEN, _uiState.value.editor.noteId))
            _uiState.update {
                it.copy(
                    activeScope = scope,
                    scopeArchiveFilter = ScopeArchiveFilter.OPEN,
                    forceKanban = null,
                    drawerOpen = false,
                    phoneEditorOpen = false,
                    bulkSelectedIds = emptySet(),
                    canGoBack = navHistory.canGoBack,
                    canGoForward = navHistory.canGoForward,
                )
            }
        }
    }

    fun setScopeArchiveFilter(filter: ScopeArchiveFilter) {
        navHistory.record(NavigationDestination(_uiState.value.activeScope, filter, _uiState.value.editor.noteId))
        _uiState.update {
            it.copy(scopeArchiveFilter = filter, canGoBack = navHistory.canGoBack, canGoForward = navHistory.canGoForward)
        }
    }

    fun setSortSpec(spec: String) {
        _uiState.update { it.copy(sortSpec = spec) }
    }

    fun toggleKanbanOverride(currentlyKanban: Boolean) {
        _uiState.update { it.copy(forceKanban = !currentlyKanban) }
    }

    fun setDrawerOpen(open: Boolean) {
        _uiState.update { it.copy(drawerOpen = open) }
    }

    fun setTabletPaneMode(mode: TabletPaneMode) {
        _uiState.update { it.copy(tabletPaneMode = mode) }
    }

    fun toggleInspector(windowWidthDp: Int = 400) {
        _uiState.update { state ->
            val opening = !state.inspectorOpen
            if (opening && windowWidthDp in 840 until 1250 && state.tabletPaneMode == TabletPaneMode.ALL_PANES) {
                state.copy(
                    inspectorOpen = true,
                    priorLeftPaneBeforeInspector = state.tabletPaneMode,
                    tabletPaneMode = TabletPaneMode.LIST_AND_EDITOR,
                )
            } else if (!opening && state.priorLeftPaneBeforeInspector != null) {
                state.copy(
                    inspectorOpen = false,
                    tabletPaneMode = state.priorLeftPaneBeforeInspector,
                    priorLeftPaneBeforeInspector = null,
                )
            } else {
                state.copy(inspectorOpen = opening)
            }
        }
    }

    fun openNote(noteId: String, fromWikilink: Boolean = false) {
        viewModelScope.launch {
            val prevId = _uiState.value.editor.noteId
            if (prevId != null && prevId != noteId) {
                maybeDiscardPristineDraft()
                flushEditorNow()
            }
            val snap = _uiState.value.snapshot ?: return@launch
            val note = snap.noteById(noteId) ?: return@launch

            // Hydrate exact disk bytes if note was loaded from cached preview (R01, V05)
            val hydratedNote = if (note.rawContent == null && note.fileKind != FileKind.BINARY) {
                val activeVault = _uiState.value.catalog.activeSummary()
                if (activeVault != null) {
                    val dir = catalogStore.vaultDirectory(activeVault)
                    val diskText = withContext(Dispatchers.IO) {
                        runCatching { SafeAtomicFileStore.readTextSafely(dir, note.relativePath) }.getOrNull()
                    }
                    if (diskText != null) {
                        val edit = if (note.isMarkdown) {
                            WorkspaceEdit.HydrateNoteContent(note.id, diskText)
                        } else {
                            WorkspaceEdit.HydrateTextFileContent(note.id, diskText)
                        }
                        val res = WorkspaceEngine.apply(snap, edit)
                        _uiState.update { it.copy(snapshot = res.snapshot) }
                        res.snapshot.noteById(note.id) ?: note
                    } else note
                } else note
            } else note

            if (fromWikilink) linkTrail.follow(hydratedNote.id) else linkTrail.resetTo(hydratedNote.id)
            searchRecents.recordNote(hydratedNote.id)
            navHistory.record(NavigationDestination(_uiState.value.activeScope, _uiState.value.scopeArchiveFilter, hydratedNote.id))
            val prevTrailTitle = linkTrail.previousNoteId?.let { _uiState.value.snapshot?.noteById(it)?.title }

            _uiState.update {
                it.copy(
                    phoneEditorOpen = true,
                    editor = EditorSessionState(
                        noteId = hydratedNote.id,
                        draftText = hydratedNote.rawContent.orEmpty(),
                        isDirty = false,
                        isEditing = false,
                        mode = if (hydratedNote.isMarkdown) EditorViewMode.RICH else EditorViewMode.RAW,
                    ),
                    recentNoteIds = searchRecents.recentNoteIds,
                    canGoBack = navHistory.canGoBack,
                    canGoForward = navHistory.canGoForward,
                    canRetraceLinkTrail = linkTrail.canRetrace,
                    linkTrailPreviousTitle = prevTrailTitle,
                )
            }
        }
    }

    fun followWikilink(rawTarget: String) {
        val snap = _uiState.value.snapshot ?: return
        val resolved = WikilinkResolver.resolveNote(snap.notes, rawTarget)
        if (resolved == null) {
            showSnackbar("Linked note \"$rawTarget\" not found")
            return
        }
        if (resolved.id == _uiState.value.editor.noteId) return
        openNote(resolved.id, fromWikilink = true)
    }

    fun navigateBackInHistory() {
        val dest = navHistory.goBack() ?: return
        applyNavigationDestination(dest)
    }

    fun navigateForwardInHistory() {
        val dest = navHistory.goForward() ?: return
        applyNavigationDestination(dest)
    }

    private fun applyNavigationDestination(dest: NavigationDestination) {
        viewModelScope.launch {
            flushEditorNow()
            val note = dest.selectedNoteId?.let { _uiState.value.snapshot?.noteById(it) }
            _uiState.update {
                it.copy(
                    activeScope = dest.scope,
                    scopeArchiveFilter = dest.archiveFilter,
                    editor = if (note != null) {
                        EditorSessionState(noteId = note.id, draftText = note.rawContent.orEmpty())
                    } else it.editor,
                    canGoBack = navHistory.canGoBack,
                    canGoForward = navHistory.canGoForward,
                )
            }
        }
    }

    /**
     * Strict single-layer Android Back / Predictive Back handler (L08, L09, L15).
     * Returns true if consumed inside Tolaria, false to let system handle app exit.
     */
    fun handleAndroidBack(): Boolean {
        val s = _uiState.value
        if (s.overlay != ActiveOverlay.None) {
            popOverlay()
            return true
        }
        if (s.drawerOpen) {
            setDrawerOpen(false)
            return true
        }
        if (s.inspectorOpen) {
            toggleInspector()
            return true
        }
        if (s.isBulkSelecting) {
            clearBulkSelection()
            return true
        }
        if (s.editor.findBarOpen) {
            setFindBarOpen(false)
            return true
        }
        if (s.editor.activeToolbarTray != null) {
            setToolbarTray(null)
            return true
        }
        if (s.editor.isEditing) {
            finishEditing()
            return true
        }
        if (s.phoneEditorOpen) {
            val prevLink = linkTrail.popPrevious()
            if (prevLink != null && s.snapshot?.noteById(prevLink) != null) {
                openNote(prevLink, fromWikilink = false)
                return true
            }
            closePhoneEditorToList()
            return true
        }
        if (s.isSearching) {
            endSearch()
            return true
        }
        if (s.activeScope != CollectionScope.Inbox) {
            selectScope(CollectionScope.Inbox)
            return true
        }
        return false
    }

    fun closePhoneEditorToList() {
        viewModelScope.launch {
            maybeDiscardPristineDraft()
            flushEditorNow()
            linkTrail.clear()
            _uiState.update {
                it.copy(
                    phoneEditorOpen = false,
                    inspectorOpen = false,
                    canRetraceLinkTrail = false,
                    linkTrailPreviousTitle = null,
                    editor = it.editor.copy(isEditing = false, findBarOpen = false, activeToolbarTray = null),
                )
            }
        }
    }

    fun handleIncomingDeepLink(rawUrl: String) {
        when (val parsed = DeepLinkCodec.parse(rawUrl)) {
            ParsedDeepLink.Ignored -> Unit
            is ParsedDeepLink.Invalid -> showSnackbar("Invalid Tolaria link (${parsed.error})")
            is ParsedDeepLink.OpenNote -> {
                viewModelScope.launch {
                    val vaults = _uiState.value.catalog.allEntries()
                    when (val resolved = DeepLinkCodec.resolveVault(parsed.vaultSlug, vaults)) {
                        DeepLinkVaultResolution.Unknown -> showSnackbar("Vault \"${parsed.vaultSlug}\" not found")
                        DeepLinkVaultResolution.Ambiguous -> showSnackbar("Multiple vaults match \"${parsed.vaultSlug}\"")
                        is DeepLinkVaultResolution.Matched -> {
                            if (!resolved.vault.isActive) {
                                switchVault(resolved.vault.id)
                                delay(200)
                            }
                            val snap = _uiState.value.snapshot ?: return@launch
                            val noteId = DeepLinkCodec.resolveNoteId(snap, parsed.relativePath)
                            if (noteId != null) {
                                openNote(noteId)
                            } else {
                                showSnackbar("Note \"${parsed.relativePath}\" not found")
                            }
                        }
                    }
                }
            }
        }
    }

    // --- Search & Bulk Selection ---

    fun startSearch() {
        _uiState.update {
            it.copy(
                isSearching = true,
                searchAllVault = it.activeScope != CollectionScope.Archive,
                searchQuery = "",
                searchFilterChips = emptySet(),
            )
        }
    }

    fun updateSearchQuery(query: String) {
        _uiState.update { it.copy(searchQuery = query) }
    }

    fun submitSearchQuery() {
        searchRecents.recordQuery(_uiState.value.searchQuery)
        _uiState.update { it.copy(recentSearches = searchRecents.recentQueries) }
    }

    fun setSearchAllVault(allVault: Boolean) {
        _uiState.update { it.copy(searchAllVault = allVault) }
    }

    fun toggleSearchChip(chip: String) {
        _uiState.update {
            val next = if (chip in it.searchFilterChips) it.searchFilterChips - chip else it.searchFilterChips + chip
            it.copy(searchFilterChips = next)
        }
    }

    fun endSearch() {
        _uiState.update { it.copy(isSearching = false, searchQuery = "", searchFilterChips = emptySet()) }
    }

    fun toggleBulkSelect(noteId: String) {
        if (_uiState.value.activeScope is CollectionScope.NeighborhoodScope) return
        _uiState.update {
            val next = if (noteId in it.bulkSelectedIds) it.bulkSelectedIds - noteId else it.bulkSelectedIds + noteId
            it.copy(bulkSelectedIds = next)
        }
    }

    fun selectAllVisible(visibleNoteIds: List<String>) {
        if (_uiState.value.activeScope is CollectionScope.NeighborhoodScope) return
        _uiState.update { it.copy(bulkSelectedIds = visibleNoteIds.toSet()) }
    }

    fun clearBulkSelection() {
        _uiState.update { it.copy(bulkSelectedIds = emptySet()) }
    }

    fun applyBulkAction(action: String, visibleIds: List<String>) {
        val snap = _uiState.value.snapshot ?: return
        val targets = visibleIds.filter { it in _uiState.value.bulkSelectedIds }
        if (targets.isEmpty()) return
        val edits = when (action) {
            "favorite" -> {
                val allFav = targets.all { snap.noteById(it)?.favorite == true }
                targets.mapNotNull { id ->
                    val n = snap.noteById(id) ?: return@mapNotNull null
                    if (n.favorite == !allFav) null else WorkspaceEdit.ToggleFavorite(id)
                }
            }
            "organize" -> targets.map { WorkspaceEdit.SetOrganized(it, true) }
            "archive" -> {
                val allArchived = targets.all { snap.noteById(it)?.archived == true }
                targets.map { WorkspaceEdit.SetArchived(it, !allArchived) }
            }
            "trash" -> {
                clearBulkSelection()
                moveNotesToTrash(targets)
                return
            }
            "delete" -> targets.map { WorkspaceEdit.DeleteNote(it) }
            else -> emptyList()
        }
        clearBulkSelection()
        if (edits.isNotEmpty()) {
            applyWorkspaceEdit(WorkspaceEdit.BulkEdit(edits), feedbackLabel = "${targets.size} notes updated")
        }
    }

    fun applyBulkFieldUpdate(field: String, value: String) {
        val snap = _uiState.value.snapshot ?: return
        val targets = _uiState.value.bulkSelectedIds.toList()
        if (targets.isEmpty()) return
        val edits = targets.mapNotNull { id ->
            val note = snap.noteById(id) ?: return@mapNotNull null
            when (field) {
                "type" -> WorkspaceEdit.ChangeNoteType(note.id, value)
                "status" -> WorkspaceEdit.UpdateProperty(note.id, "status", PropertyValue.Text(value))
                "folder" -> WorkspaceEdit.MoveNoteToFolder(note.id, value)
                else -> null
            }
        }
        clearBulkSelection()
        closeAllOverlays()
        if (edits.isNotEmpty()) {
            val label = when (field) {
                "type" -> "Type"
                "status" -> "Status"
                else -> "Folder"
            }
            applyWorkspaceEdit(WorkspaceEdit.BulkEdit(edits), feedbackLabel = "$label updated on ${edits.size} notes")
        }
    }

    // --- Recoverable Trash ("Recently deleted") ---

    fun moveNotesToTrash(noteIds: List<String>) {
        val snap = _uiState.value.snapshot ?: return
        val vaultRoot = vaultRootForCurrent() ?: return
        val targets = noteIds.mapNotNull { snap.noteById(it) }.filter { it.isMarkdown }
        if (targets.isEmpty()) return

        viewModelScope.launch {
            flushEditorNow()
            val trashedItems = mutableListOf<TrashedNote>()
            withContext(Dispatchers.IO) {
                for (note in targets) {
                    TrashStore.moveToTrash(vaultRoot, note)?.let { trashedItems.add(it) }
                }
            }
            val deleteEdits = targets.map { WorkspaceEdit.DeleteNote(it.id) }
            val bulk = if (deleteEdits.size == 1) deleteEdits.first() else WorkspaceEdit.BulkEdit(deleteEdits)
            applyWorkspaceEdit(bulk, recordUndo = false)
            val refreshedTrash = withContext(Dispatchers.IO) { TrashStore.listTrashed(vaultRoot) }
            _uiState.update { state ->
                val closedCurrent = state.editor.noteId in noteIds
                state.copy(
                    trashedNotes = refreshedTrash,
                    phoneEditorOpen = if (closedCurrent) false else state.phoneEditorOpen,
                    inspectorOpen = if (closedCurrent) false else state.inspectorOpen,
                )
            }
            val msg = if (trashedItems.size == 1) "Note moved to trash" else "${trashedItems.size} notes moved to trash"
            showSnackbar(
                message = msg,
                actionLabel = "Undo",
                onAction = {
                    trashedItems.forEach { restoreTrashedNote(it.id, silent = true) }
                    showSnackbar("Restored")
                },
            )
        }
    }

    fun restoreTrashedNote(trashedId: String, silent: Boolean = false) {
        val vaultRoot = vaultRootForCurrent() ?: return
        val active = _uiState.value.catalog.activeSummary() ?: return
        viewModelScope.launch {
            val restored = withContext(Dispatchers.IO) { TrashStore.restore(vaultRoot, trashedId) }
            if (restored != null) {
                closeAllOverlays()
                openVaultInternal(active)
                if (!silent) showSnackbar("Note restored")
            }
        }
    }

    fun purgeTrashedNote(trashedId: String) {
        val vaultRoot = vaultRootForCurrent() ?: return
        viewModelScope.launch {
            val ok = withContext(Dispatchers.IO) { TrashStore.purge(vaultRoot, trashedId) }
            val refreshed = withContext(Dispatchers.IO) { TrashStore.listTrashed(vaultRoot) }
            _uiState.update { it.copy(trashedNotes = refreshed) }
            closeAllOverlays()
            if (ok) showSnackbar("Permanently deleted")
        }
    }

    fun emptyTrash() {
        val vaultRoot = vaultRootForCurrent() ?: return
        viewModelScope.launch {
            val count = withContext(Dispatchers.IO) { TrashStore.emptyTrash(vaultRoot) }
            _uiState.update { it.copy(trashedNotes = emptyList()) }
            closeAllOverlays()
            if (count > 0) showSnackbar("Permanently deleted")
        }
    }

    // --- Adaptive Layout, Focus Mode, Board Tabs & Checklists ---

    fun toggleFocusMode() {
        _uiState.update { it.copy(focusMode = !it.focusMode, inspectorOpen = false) }
    }

    fun setTabletListWidthDp(widthDp: Float?) {
        _uiState.update { it.copy(tabletListWidthDp = widthDp) }
    }

    fun setSelectedPhoneBoardColumn(index: Int) {
        _uiState.update { it.copy(selectedPhoneBoardColumn = index.coerceAtLeast(0)) }
    }

    fun toggleShowCompletedTasks() {
        _uiState.update { it.copy(showCompletedTasks = !it.showCompletedTasks) }
    }

    fun toggleTaskInNote(noteId: String, bodyLineIndex: Int) {
        val snap = _uiState.value.snapshot ?: return
        val note = snap.noteById(noteId) ?: return
        val currentRaw = if (_uiState.value.editor.noteId == noteId && _uiState.value.editor.isDirty) {
            _uiState.value.editor.draftText
        } else {
            note.rawContent ?: run {
                val root = vaultRootForCurrent() ?: return
                runCatching { SafeAtomicFileStore.resolveSafeFile(root, note.relativePath).readText(Charsets.UTF_8) }.getOrNull()
            } ?: return
        }
        val updated = TaskCheckboxEditor.toggleAtBodyLine(currentRaw, bodyLineIndex) ?: return
        applyWorkspaceEdit(
            WorkspaceEdit.UpdateNoteContent(noteId, updated),
            feedbackLabel = "Checklist updated",
        )
        if (_uiState.value.editor.noteId == noteId) {
            _uiState.update { it.copy(editor = it.editor.copy(draftText = updated, isDirty = false, revision = it.editor.revision + 1)) }
        }
    }

    fun jumpToHeadingLine(bodyLineIndex: Int) {
        closeAllOverlays()
        _uiState.update {
            it.copy(
                editor = it.editor.copy(
                    mode = if (it.editor.mode == EditorViewMode.RAW) EditorViewMode.RICH else it.editor.mode,
                    scrollToLine = bodyLineIndex,
                    scrollRequestId = System.currentTimeMillis(),
                ),
            )
        }
    }

    fun appendHeadingToCurrentNote(headingText: String) {
        val clean = headingText.trim()
        if (clean.isEmpty()) return
        val ed = _uiState.value.editor
        val prefix = if (ed.draftText.endsWith("\n\n") || ed.draftText.isEmpty()) "" else if (ed.draftText.endsWith("\n")) "\n" else "\n\n"
        val next = "${ed.draftText}$prefix## $clean\n\n"
        updateEditorDraft(next, next.length, next.length)
        viewModelScope.launch { flushEditorNow() }
        closeAllOverlays()
        showSnackbar("Heading added")
    }

    // --- Templates & Incoming Share Capture ---

    fun createNoteFromTemplate(title: String, typeName: String, bodyMarkdown: String, folderPath: String? = null) {
        val cleanTitle = title.trim().ifEmpty { "Untitled" }
        closeAllOverlays()
        val folder = folderPath ?: (_uiState.value.activeScope as? CollectionScope.FolderScope)?.folderPath
        createNewNote(
            explicitDefaults = CreateNoteDefaults(
                type = typeName,
                folderPath = folder,
                template = "# $cleanTitle\n\n$bodyMarkdown\n",
            ),
        )
    }

    fun handleIncomingShareIntent(subject: String?, text: String?) {
        val body = text?.trim().orEmpty()
        if (body.isEmpty() && subject.isNullOrBlank()) return
        val isLink = body.startsWith("http://", ignoreCase = true) || body.startsWith("https://", ignoreCase = true)
        val derivedTitle = subject?.trim()?.ifEmpty { null }
            ?: body.lines().firstOrNull()?.take(60)?.trim()?.ifEmpty { null }
            ?: "Shared note"
        pushOverlay(ActiveOverlay.IncomingCapture(initialTitle = derivedTitle, initialText = body, isLink = isLink))
    }

    fun saveIncomingCapture(title: String, text: String, appendToNoteId: String?) {
        val cleanTitle = title.trim().ifEmpty { "Captured note" }
        val cleanText = text.trim()
        if (cleanText.isEmpty()) return
        closeAllOverlays()
        if (appendToNoteId != null) {
            val snap = _uiState.value.snapshot ?: return
            val target = snap.noteById(appendToNoteId) ?: return
            val existing = target.rawContent ?: run {
                val root = vaultRootForCurrent() ?: return
                runCatching { SafeAtomicFileStore.resolveSafeFile(root, target.relativePath).readText(Charsets.UTF_8) }.getOrNull()
            }.orEmpty()
            val sep = if (existing.endsWith("\n\n") || existing.isEmpty()) "" else if (existing.endsWith("\n")) "\n" else "\n\n"
            val next = "$existing$sep## $cleanTitle\n\n$cleanText\n"
            applyWorkspaceEdit(WorkspaceEdit.UpdateNoteContent(target.id, next), feedbackLabel = "Added to ${target.title}")
            openNote(target.id)
        } else {
            selectScope(CollectionScope.Inbox)
            createNewNote(
                explicitDefaults = CreateNoteDefaults(
                    type = "Note",
                    template = "# $cleanTitle\n\n$cleanText\n",
                ),
            )
            showSnackbar("Saved to Inbox")
        }
    }

    // --- Version History (Real Git Commits + Local Session Checkpoints) ---

    fun recordSessionCheckpoint(noteId: String, content: String) {
        if (content.isBlank()) return
        val currentList = _uiState.value.noteRevisions[noteId].orEmpty()
        val now = System.currentTimeMillis()
        val latest = currentList.firstOrNull { it.source == "session" }
        if (latest != null && latest.content == content) return
        val fmt = java.text.SimpleDateFormat("h:mm a", java.util.Locale.getDefault())
        val entry = NoteRevision(
            id = "sess-$now",
            timestampMs = now,
            stampLabel = fmt.format(java.util.Date(now)),
            summary = "Edited locally",
            content = content,
            source = "session",
        )
        val merged = (listOf(entry) + currentList).take(20)
        _uiState.update { it.copy(noteRevisions = it.noteRevisions + (noteId to merged)) }
    }

    fun openVersionHistory(noteId: String) {
        pushOverlay(ActiveOverlay.VersionHistory(noteId))
        val snap = _uiState.value.snapshot ?: return
        val note = snap.noteById(noteId) ?: return
        val vaultRoot = vaultRootForCurrent() ?: return
        viewModelScope.launch {
            val gitHistory = withContext(Dispatchers.IO) {
                gitEngine.getNoteHistory(vaultRoot, note.relativePath, maxEntries = 20)
            }
            val existingSession = _uiState.value.noteRevisions[noteId].orEmpty().filter { it.source == "session" }
            val combined = (existingSession + gitHistory)
                .distinctBy { it.content }
                .sortedByDescending { it.timestampMs }
                .take(20)
            _uiState.update { it.copy(noteRevisions = it.noteRevisions + (noteId to combined)) }
        }
    }

    fun restoreNoteRevision(noteId: String, revisionContent: String) {
        val snap = _uiState.value.snapshot ?: return
        val note = snap.noteById(noteId) ?: return
        val currentRaw = if (_uiState.value.editor.noteId == noteId) _uiState.value.editor.draftText else note.rawContent.orEmpty()
        val currentFm = md.tolaria.android.core.markdown.FrontmatterParser.parse(currentRaw)
        val targetFm = md.tolaria.android.core.markdown.FrontmatterParser.parse(revisionContent)
        val currentPrefixLen = (currentRaw.length - currentFm.body.length).coerceAtLeast(0)
        val preservedHeader = currentRaw.substring(0, currentPrefixLen)
        val merged = preservedHeader + targetFm.body
        closeAllOverlays()
        applyWorkspaceEdit(WorkspaceEdit.UpdateNoteContent(noteId, merged), feedbackLabel = "Version restored")
        if (_uiState.value.editor.noteId == noteId) {
            _uiState.update { it.copy(editor = it.editor.copy(draftText = merged, isDirty = false, revision = it.editor.revision + 1)) }
        }
    }

    // --- Real ZIP Vault Export & Cache Clear ---

    fun exportActiveVaultZip(context: Context, onReady: (File) -> Unit) {
        val active = _uiState.value.catalog.activeSummary() ?: return
        val root = catalogStore.vaultDirectory(active)
        viewModelScope.launch {
            flushEditorNow()
            val result = withContext(Dispatchers.IO) {
                runCatching {
                    VaultExporter.exportVaultToZip(root, active.label, File(context.cacheDir, "exports"))
                }
            }
            result.onSuccess { zip ->
                onReady(zip)
                showSnackbar("Exported ${zip.name}")
            }.onFailure { err ->
                showSnackbar("Export failed: ${err.message}")
            }
        }
    }

    fun clearCachedPreviews(context: Context) {
        viewModelScope.launch {
            val freedBytes = withContext(Dispatchers.IO) {
                val imgCache = File(context.cacheDir, "image_cache")
                val size = imgCache.walkTopDown().filter { it.isFile }.sumOf { it.length() }
                imgCache.deleteRecursively()
                size
            }
            val label = if (freedBytes > 1024 * 1024) "${freedBytes / (1024 * 1024)} MB" else "cached previews"
            closeAllOverlays()
            showSnackbar("Cleared $label · Changes saved")
        }
    }

    // --- Account, Publishing, Shared With Me & Feedback State ---

    fun completeAccountSignIn(name: String, email: String, method: String) {
        val updated = _uiState.value.account.copy(
            authenticated = true,
            name = name.trim().ifEmpty { _uiState.value.account.name },
            email = email.trim().ifEmpty { _uiState.value.account.email },
        )
        _uiState.update { it.copy(account = updated) }
        val stack = _uiState.value.overlayStack
        val resumeTarget = stack.lastOrNull { it is ActiveOverlay.PublishLink || it is ActiveOverlay.SharedInvitation }
        if (resumeTarget != null) {
            val idx = stack.lastIndexOf(resumeTarget)
            _uiState.update { it.copy(overlay = resumeTarget, overlayStack = stack.take(idx)) }
        } else {
            _uiState.update {
                it.copy(
                    overlay = ActiveOverlay.AccountReady(method),
                    overlayStack = stack.filterNot { o ->
                        o is ActiveOverlay.Account || o is ActiveOverlay.AccountAuth || o is ActiveOverlay.AccountVerify ||
                            o is ActiveOverlay.AccountExpired || o is ActiveOverlay.AccountRecovery
                    },
                )
            }
        }
    }

    fun updateAccountProfile(name: String, color: String) {
        val clean = name.trim()
        if (clean.isEmpty()) return
        _uiState.update {
            it.copy(account = it.account.copy(authenticated = true, name = clean, avatarColor = color))
        }
        popOverlay()
        showSnackbar("Profile saved")
    }

    fun signOutAccountDevice(deviceId: String) {
        val dev = _uiState.value.account.devices.firstOrNull { it.id == deviceId }
        _uiState.update {
            it.copy(account = it.account.copy(devices = it.account.devices.filterNot { d -> d.id == deviceId }))
        }
        popOverlay()
        if (dev != null) showSnackbar("${dev.name} signed out")
    }

    fun signOutLocalAccount() {
        _uiState.update { it.copy(account = it.account.copy(authenticated = false)) }
        popOverlay()
        showSnackbar("Signed out")
    }

    fun deleteLocalAccount() {
        _uiState.update {
            it.copy(
                account = LocalAccountState(),
                publishedLinks = emptyMap(),
                sharedInviteStatus = "pending",
                overlay = ActiveOverlay.Account,
                overlayStack = emptyList(),
            )
        }
        showSnackbar("Account removed from device")
    }

    fun setPublishDuration(noteId: String, durationSeconds: Long) {
        val cur = _uiState.value.publishedLinks[noteId] ?: PublishedLinkState()
        _uiState.update { it.copy(publishedLinks = it.publishedLinks + (noteId to cur.copy(durationSeconds = durationSeconds))) }
    }

    fun createOrUpdatePublishedLink(noteId: String) {
        val note = _uiState.value.snapshot?.noteById(noteId) ?: return
        val raw = if (_uiState.value.editor.noteId == noteId) _uiState.value.editor.draftText else note.rawContent.orEmpty()
        val body = md.tolaria.android.core.markdown.FrontmatterParser.parse(raw).body
        val cur = _uiState.value.publishedLinks[noteId] ?: PublishedLinkState()
        val wasActive = cur.active
        val next = cur.copy(
            active = true,
            status = "active",
            expiresAtMs = System.currentTimeMillis() + cur.durationSeconds * 1000L,
            snapshotTitle = note.title,
            snapshotBodyMarkdown = body,
        )
        _uiState.update { it.copy(publishedLinks = it.publishedLinks + (noteId to next)) }
        showSnackbar(if (wasActive) "Shared copy updated" else "Read-only link created")
    }

    fun revokePublishedLink(noteId: String) {
        val cur = _uiState.value.publishedLinks[noteId] ?: PublishedLinkState()
        val next = cur.copy(active = false, status = "revoked", expiresAtMs = null, snapshotBodyMarkdown = "")
        _uiState.update { it.copy(publishedLinks = it.publishedLinks + (noteId to next)) }
        popOverlay()
        showSnackbar("Link revoked")
    }

    fun setSharedInviteStatus(status: String, feedback: String? = null) {
        _uiState.update { it.copy(sharedInviteStatus = status) }
        if (feedback != null) showSnackbar(feedback)
    }

    fun saveFeedbackDraft(draft: String) {
        _uiState.update { it.copy(feedbackDraft = draft) }
        popOverlay()
        showSnackbar("Feedback draft saved")
    }

    // --- Markdown File Import Preview ---

    fun prepareMarkdownImportFromUris(context: Context, uris: List<Uri>) {
        if (uris.isEmpty()) return
        val existingStems = _uiState.value.snapshot?.notes.orEmpty()
            .map { it.filename.removeSuffix(".md").lowercase() }
            .toMutableSet()
        viewModelScope.launch {
            val drafts = withContext(Dispatchers.IO) {
                uris.mapIndexedNotNull { idx, uri ->
                    val content = runCatching {
                        context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
                    }.getOrNull() ?: return@mapIndexedNotNull null
                    val rawName = uri.lastPathSegment?.substringAfterLast('/')?.substringAfterLast(':') ?: "Imported-$idx.md"
                    val baseStem = rawName.removeSuffix(".md").ifBlank { "Imported-$idx" }
                    var target = baseStem
                    var n = 2
                    while (target.lowercase() in existingStems) {
                        target = "$baseStem ($n)"
                        n++
                    }
                    existingStems.add(target.lowercase())
                    ImportedDraftFile(
                        id = "imp-$idx-${System.currentTimeMillis()}",
                        filename = "$baseStem.md",
                        targetStem = target,
                        body = content,
                        selected = true,
                    )
                }
            }
            _uiState.update { it.copy(pendingImportFiles = drafts) }
            if (drafts.isNotEmpty()) pushOverlay(ActiveOverlay.ImportReview)
        }
    }

    fun toggleImportDraft(id: String) {
        _uiState.update {
            it.copy(pendingImportFiles = it.pendingImportFiles.map { f -> if (f.id == id) f.copy(selected = !f.selected) else f })
        }
    }

    fun commitPendingImport() {
        val picked = _uiState.value.pendingImportFiles.filter { it.selected }
        if (picked.isEmpty()) return
        val vaultRoot = vaultRootForCurrent() ?: return
        val active = _uiState.value.catalog.activeSummary() ?: return
        viewModelScope.launch {
            withContext(Dispatchers.IO) {
                for (item in picked) {
                    val file = SafeAtomicFileStore.resolveSafeFile(vaultRoot, "${item.targetStem}.md")
                    SafeAtomicFileStore.writeTextAtomically(file, item.body)
                }
            }
            _uiState.update { it.copy(pendingImportFiles = emptyList()) }
            closeAllOverlays()
            openVaultInternal(active)
            showSnackbar(if (picked.size == 1) "1 note imported" else "${picked.size} notes imported")
        }
    }

    // --- Editor Session, Formatting, Slash, Find, Blocks ---

    fun startEditing() {
        _uiState.update { it.copy(editor = it.editor.copy(isEditing = true)) }
    }

    fun finishEditing() {
        viewModelScope.launch {
            flushEditorNow()
            _uiState.update {
                it.copy(editor = it.editor.copy(isEditing = false, activeToolbarTray = null))
            }
        }
    }

    fun setEditorMode(mode: EditorViewMode) {
        viewModelScope.launch {
            flushEditorNow()
            _uiState.update { it.copy(editor = it.editor.copy(mode = mode)) }
        }
    }

    fun updateEditorDraft(newText: String, selStart: Int = newText.length, selEnd: Int = newText.length) {
        val noteId = _uiState.value.editor.noteId ?: return
        if (_uiState.value.editor.isFrozenForSync) return
        pristineGuard.onUserEdited(noteId, newText)

        val currentRev = _uiState.value.editor.revision + 1
        _uiState.update {
            it.copy(
                editor = it.editor.copy(
                    draftText = newText,
                    isDirty = true,
                    selectionStart = selStart,
                    selectionEnd = selEnd,
                    revision = currentRev,
                ),
            )
        }
        // 250ms idle autosave matching R03
        autosaveJob?.cancel()
        autosaveJob = viewModelScope.launch {
            delay(250L)
            flushEditorNow()
        }
    }

    fun updateEditorSelection(start: Int, end: Int) {
        _uiState.update { it.copy(editor = it.editor.copy(selectionStart = start, selectionEnd = end)) }
    }

    fun setToolbarTray(tray: String?) {
        _uiState.update {
            val next = if (it.editor.activeToolbarTray == tray) null else tray
            it.copy(editor = it.editor.copy(activeToolbarTray = next))
        }
    }

    fun toggleHeadingFold(headingKey: String) {
        _uiState.update {
            val set = it.editor.collapsedHeadings
            val next = if (headingKey in set) set - headingKey else set + headingKey
            it.copy(editor = it.editor.copy(collapsedHeadings = next))
        }
    }

    fun applyFormatAction(action: FormatAction, plainText: String = "", attachmentMd: String = "") {
        val ed = _uiState.value.editor
        val res = MarkdownFormatting.apply(
            text = ed.draftText,
            selection = TextSelectionRange(ed.selectionStart, ed.selectionEnd),
            action = action,
            plainTextToPaste = plainText,
            attachmentMarkdown = attachmentMd,
        )
        updateEditorDraft(res.text, res.selection.start, res.selection.end)
    }

    fun toggleTaskAtBodyLine(bodyLineIndex: Int) {
        val note = _uiState.value.selectedNote ?: return
        val content = if (_uiState.value.editor.isDirty) _uiState.value.editor.draftText else note.rawContent ?: return
        val updated = TaskCheckboxEditor.toggleAtBodyLine(content, bodyLineIndex) ?: return
        updateEditorDraft(updated, _uiState.value.editor.selectionStart, _uiState.value.editor.selectionEnd)
        viewModelScope.launch { flushEditorNow() }
    }

    fun setFindBarOpen(open: Boolean, replaceExpanded: Boolean = false) {
        _uiState.update {
            it.copy(
                editor = it.editor.copy(
                    findBarOpen = open,
                    findReplaceExpanded = replaceExpanded,
                    activeFindIndex = 0,
                ),
            )
        }
    }

    fun updateFindState(query: String? = null, replace: String? = null, options: FindOptions? = null, activeIndex: Int? = null) {
        _uiState.update {
            it.copy(
                editor = it.editor.copy(
                    findQuery = query ?: it.editor.findQuery,
                    replaceQuery = replace ?: it.editor.replaceQuery,
                    findOptions = options ?: it.editor.findOptions,
                    activeFindIndex = activeIndex ?: it.editor.activeFindIndex,
                ),
            )
        }
    }

    fun replaceActiveFindMatch() {
        val ed = _uiState.value.editor
        val next = EditorFindEngine.replaceActive(ed.draftText, ed.findQuery, ed.replaceQuery, ed.findOptions, ed.activeFindIndex)
            ?: return
        updateEditorDraft(next)
    }

    fun replaceAllFindMatches() {
        val ed = _uiState.value.editor
        val next = EditorFindEngine.replaceAll(ed.draftText, ed.findQuery, ed.replaceQuery, ed.findOptions) ?: return
        updateEditorDraft(next)
    }

    fun updateSourceBlock(key: String, newContent: String, language: String?) {
        val (updated, ok) = MarkdownSourceBlocks.updateBlock(_uiState.value.editor.draftText, key, newContent, language)
        if (ok) {
            updateEditorDraft(updated)
            viewModelScope.launch { flushEditorNow() }
        }
        popOverlay()
    }

    fun updateMarkdownTable(key: String, headers: List<String>, rows: List<List<String>>, alignments: List<TableAlignment>) {
        val (updated, ok) = MarkdownTables.updateTable(_uiState.value.editor.draftText, key, headers, rows, alignments)
        if (ok) {
            updateEditorDraft(updated)
            viewModelScope.launch { flushEditorNow() }
        }
        popOverlay()
    }

    fun updateWhiteboard(key: String, width: String, height: String, snapshotJson: String) {
        val (updated, ok) = TldrawWhiteboards.updateWhiteboard(_uiState.value.editor.draftText, key, width, height, snapshotJson)
        if (ok) {
            updateEditorDraft(updated)
            viewModelScope.launch { flushEditorNow() }
        }
        popOverlay()
    }

    fun importAttachmentUri(context: Context, uri: Uri) {
        val active = _uiState.value.catalog.activeSummary() ?: return
        val vaultDir = catalogStore.vaultDirectory(active)
        viewModelScope.launch {
            val res = withContext(Dispatchers.IO) { runCatching { AttachmentManager.importFromUri(context, vaultDir, uri) } }
            res.onSuccess { imp ->
                applyFormatAction(FormatAction.ATTACHMENT, attachmentMd = imp.markdownInsertion)
                showSnackbar("Attached ${imp.displayName}")
            }.onFailure {
                showSnackbar("Could not attach file")
            }
        }
    }

    fun initializeNoteFrontmatter() {
        val ed = _uiState.value.editor
        val updated = FrontmatterWriter.initializeFrontmatter(ed.draftText)
        updateEditorDraft(updated)
        viewModelScope.launch { flushEditorNow() }
    }

    fun repairNoteFrontmatter() {
        val ed = _uiState.value.editor
        val updated = FrontmatterWriter.repairMalformedFrontmatter(ed.draftText)
        updateEditorDraft(updated)
        viewModelScope.launch { flushEditorNow() }
    }

    suspend fun flushEditorNow(): Boolean {
        autosaveJob?.cancel()
        val state = _uiState.value
        val ed = state.editor
        val noteId = ed.noteId ?: return true
        val snap = state.snapshot ?: return true
        if (!ed.isDirty || snap.source.isCachedPreview) return true
        val note = snap.noteById(noteId) ?: return true
        val edit = if (note.isMarkdown) {
            WorkspaceEdit.UpdateNoteContent(noteId, ed.draftText)
        } else {
            WorkspaceEdit.UpdateTextFileContent(noteId, ed.draftText)
        }
        val revAtStart = ed.revision
        val ok = applyWorkspaceEditSuspend(edit, recordUndo = false)
        if (ok) {
            _uiState.update { cur ->
                if (cur.editor.noteId == noteId && cur.editor.revision == revAtStart) {
                    cur.copy(editor = cur.editor.copy(isDirty = false))
                } else cur
            }
            if (_uiState.value.settings.autoGit) autoGitScheduler.onVaultEdited()
        }
        return ok
    }

    private suspend fun maybeDiscardPristineDraft() {
        val ed = _uiState.value.editor
        val id = ed.noteId ?: return
        if (pristineGuard.shouldDiscardOnLeave(id, ed.draftText)) {
            pristineGuard.clear()
            applyWorkspaceEditSuspend(WorkspaceEdit.DeleteNote(id), recordUndo = false)
        }
    }

    // --- Workspace Operations (All 38 W01–W38) ---

    fun createNewNote(title: String = "", explicitDefaults: CreateNoteDefaults? = null) {
        viewModelScope.launch {
            flushEditorNow()
            val scope = _uiState.value.activeScope
            val defaults = explicitDefaults ?: when (scope) {
                is CollectionScope.TypeScope -> CreateNoteDefaults(type = scope.typeName)
                is CollectionScope.FolderScope -> CreateNoteDefaults(folderPath = scope.folderPath)
                CollectionScope.Favorites -> CreateNoteDefaults(favorite = true)
                else -> CreateNoteDefaults(type = "Note")
            }
            val snap = _uiState.value.snapshot ?: return@launch
            val res = WorkspaceEngine.apply(snap, WorkspaceEdit.CreateNote(title, defaults))
            if (res.error != null || res.createdNoteId == null) {
                showSnackbar(res.error ?: "Unable to create note")
                return@launch
            }
            val active = _uiState.value.catalog.activeSummary() ?: return@launch
            val dir = catalogStore.vaultDirectory(active)
            runCatching { persistence.executeWrites(active.id, dir, res.writes) }
                .onFailure { showSnackbar("Failed to save new note"); return@launch }

            val created = res.snapshot.noteById(res.createdNoteId)!!
            pristineGuard.markCreated(created.id, created.rawContent.orEmpty())
            res.inverseEdit?.let { undoHistory.push(WorkspaceEdit.CreateNote(title, defaults), it, "Create note") }
            linkTrail.resetTo(created.id)
            posthog.captureAsync(viewModelScope, "note_created")
            withContext(Dispatchers.IO) { snapshotCache.save(res.snapshot) }

            val initialBodyCursor = created.rawContent.orEmpty().indexOf("# ").let { if (it >= 0) it + 2 else created.rawContent.orEmpty().length }
            _uiState.update {
                it.copy(
                    snapshot = res.snapshot,
                    syncRecord = syncLedger.get(active.id),
                    phoneEditorOpen = true,
                    overlay = ActiveOverlay.None,
                    canUndo = undoHistory.canUndo,
                    canRedo = undoHistory.canRedo,
                    editor = EditorSessionState(
                        noteId = created.id,
                        draftText = created.rawContent.orEmpty(),
                        isEditing = true,
                        selectionStart = initialBodyCursor,
                        selectionEnd = initialBodyCursor,
                    ),
                )
            }
        }
    }

    fun applyWorkspaceEdit(edit: WorkspaceEdit, feedbackLabel: String? = null, recordUndo: Boolean = true) {
        viewModelScope.launch {
            if (edit !is WorkspaceEdit.UpdateNoteContent && edit !is WorkspaceEdit.UpdateTextFileContent) {
                flushEditorNow()
            }
            val ok = applyWorkspaceEditSuspend(edit, recordUndo)
            if (ok && feedbackLabel != null) {
                showSnackbar(
                    message = feedbackLabel,
                    actionLabel = if (recordUndo && undoHistory.canUndo) "Undo" else null,
                    onAction = if (recordUndo && undoHistory.canUndo) ({ undoLastWorkspaceEdit() }) else null,
                )
            }
        }
    }

    private suspend fun applyWorkspaceEditSuspend(edit: WorkspaceEdit, recordUndo: Boolean): Boolean {
        val snap = _uiState.value.snapshot ?: return false
        val active = _uiState.value.catalog.activeSummary() ?: return false
        if (snap.source.isCachedPreview) {
            showSnackbar("Loading vault — retry in a moment")
            return false
        }
        val res = WorkspaceEngine.apply(snap, edit)
        if (res.error != null) {
            showSnackbar(res.error)
            return false
        }
        val dir = catalogStore.vaultDirectory(active)
        val writeRes = withContext(Dispatchers.IO) { runCatching { persistence.executeWrites(active.id, dir, res.writes) } }
        if (writeRes.isFailure) {
            crashReporter.captureSync(writeRes.exceptionOrNull()!!, "workspace-write")
            showSnackbar("Write failed", actionLabel = "Retry", onAction = { applyWorkspaceEdit(edit, null, recordUndo) })
            return false
        }
        if (recordUndo && res.inverseEdit != null) {
            undoHistory.push(edit, res.inverseEdit)
        }
        // Keep navigation history consistent across renames/moves
        if (edit is WorkspaceEdit.RenameNoteFile || edit is WorkspaceEdit.MoveNoteToFolder) {
            val prevId = if (edit is WorkspaceEdit.RenameNoteFile) edit.noteId else (edit as WorkspaceEdit.MoveNoteToFolder).noteId
            val nextId = res.snapshot.selectedNoteId
            if (nextId != null && nextId != prevId) navHistory.rewriteNotePath(prevId, nextId)
        } else if (edit is WorkspaceEdit.RenameFolder) {
            val parent = edit.folderPath.substringBeforeLast('/', "")
            val nextFolder = if (parent.isNotEmpty()) "$parent/${edit.name.trim()}" else edit.name.trim()
            navHistory.rewriteFolderPath(edit.folderPath, nextFolder)
        }
        withContext(Dispatchers.IO) { snapshotCache.save(res.snapshot) }
        val activeNote = res.snapshot.noteById(_uiState.value.editor.noteId) ?: res.snapshot.noteById(res.snapshot.selectedNoteId)

        _uiState.update { cur ->
            val refreshEditor = activeNote != null && (cur.editor.noteId != activeNote.id || !cur.editor.isDirty || edit !is WorkspaceEdit.UpdateNoteContent)
            cur.copy(
                snapshot = res.snapshot,
                syncRecord = syncLedger.get(active.id),
                canUndo = undoHistory.canUndo,
                canRedo = undoHistory.canRedo,
                editor = if (refreshEditor) {
                    cur.editor.copy(
                        noteId = activeNote.id,
                        draftText = activeNote.rawContent.orEmpty(),
                        isDirty = false,
                    )
                } else cur.editor,
            )
        }
        if (_uiState.value.settings.autoGit) autoGitScheduler.onVaultEdited()
        return true
    }

    fun undoLastWorkspaceEdit() {
        viewModelScope.launch {
            val entry = undoHistory.popUndo() ?: return@launch
            applyWorkspaceEditSuspend(entry.inverse, recordUndo = false)
            _uiState.update { it.copy(canUndo = undoHistory.canUndo, canRedo = undoHistory.canRedo) }
        }
    }

    fun redoLastWorkspaceEdit() {
        viewModelScope.launch {
            val entry = undoHistory.popRedo() ?: return@launch
            applyWorkspaceEditSuspend(entry.forward, recordUndo = false)
            _uiState.update { it.copy(canUndo = undoHistory.canUndo, canRedo = undoHistory.canRedo) }
        }
    }

    fun renameSelectedNoteToTitle() {
        val note = _uiState.value.selectedNote ?: return
        val stem = WorkspacePathRewriter.slugifyStem(note.title)
        applyWorkspaceEdit(WorkspaceEdit.RenameNoteFile(note.id, stem), "Renamed to $stem.md")
    }

    fun duplicateSelectedNote() {
        val note = _uiState.value.selectedNote ?: return
        val copyTitle = "${note.title} copy"
        val body = note.rawContent.orEmpty()
        applyWorkspaceEdit(
            WorkspaceEdit.CreateNote(copyTitle, CreateNoteDefaults(type = note.type, status = note.status.ifEmpty { null }, folderPath = note.folderPath.ifEmpty { null }, template = body)),
            "Copy created",
        )
    }

    // --- GitHub Auth, Clone, Sync & Conflicts ---

    fun startGitHubDeviceSignIn() {
        githubPollJob?.cancel()
        viewModelScope.launch {
            _uiState.update { it.copy(githubLoading = true, githubError = null, githubDeviceCode = null) }
            val codeRes = runCatching { githubAuth.beginDeviceSignIn(BuildConfig.GITHUB_APP_CLIENT_ID) }
            codeRes.onFailure { err ->
                _uiState.update { it.copy(githubLoading = false, githubError = err.message ?: "Unable to contact GitHub") }
                return@launch
            }
            val code = codeRes.getOrThrow()
            _uiState.update { it.copy(githubLoading = false, githubDeviceCode = code) }
            githubPollJob = viewModelScope.launch {
                val sessionRes = runCatching { githubAuth.pollDeviceSignIn(BuildConfig.GITHUB_APP_CLIENT_ID, code) }
                sessionRes.onSuccess { session ->
                    withContext(Dispatchers.IO) { githubSessionStore.save(session) }
                    _uiState.update { it.copy(githubSession = session, githubDeviceCode = null, githubError = null) }
                    loadGitHubRepositories()
                    showSnackbar("Signed in as @${session.login}")
                }.onFailure { err ->
                    _uiState.update { it.copy(githubError = err.message ?: "Sign-in cancelled or expired") }
                }
            }
        }
    }

    fun cancelGitHubSignIn() {
        githubPollJob?.cancel()
        _uiState.update { it.copy(githubDeviceCode = null, githubLoading = false, githubError = null) }
    }

    fun signOutGitHub() {
        githubPollJob?.cancel()
        githubReposJob?.cancel()
        viewModelScope.launch {
            withContext(Dispatchers.IO) { githubSessionStore.clear() }
            _uiState.update {
                it.copy(
                    githubSession = null,
                    githubRepos = emptyList(),
                    githubReposLoaded = false,
                    githubInstallationsCount = 0,
                    githubDeviceCode = null,
                    githubError = null,
                    cloneError = null,
                )
            }
            showSnackbar("Signed out of GitHub")
        }
    }

    fun loadGitHubRepositories() {
        val session = _uiState.value.githubSession ?: return
        githubReposJob?.cancel()
        githubReposJob = viewModelScope.launch {
            _uiState.update { it.copy(githubLoading = true, githubError = null) }
            val clientId = if (session.provider == "github-app") BuildConfig.GITHUB_APP_CLIENT_ID else BuildConfig.GITHUB_LEGACY_CLIENT_ID
            val res = runCatching {
                var valid = githubAuth.refreshSessionIfNeeded(session, clientId)
                if (valid != session) withContext(Dispatchers.IO) { githubSessionStore.save(valid) }
                try {
                    valid to githubAuth.listRepositoriesDetailed(valid, page = 1)
                } catch (err: Exception) {
                    if (err.message == "githubAuthorizationExpired" && !valid.refreshToken.isNullOrBlank()) {
                        val forced = githubAuth.refreshSessionIfNeeded(valid.copy(expiresAt = 0L), clientId)
                        withContext(Dispatchers.IO) { githubSessionStore.save(forced) }
                        forced to githubAuth.listRepositoriesDetailed(forced, page = 1)
                    } else {
                        throw err
                    }
                }
            }
            res.onSuccess { (validSession, result) ->
                _uiState.update {
                    it.copy(
                        githubSession = validSession,
                        githubRepos = result.repositories,
                        githubReposLoaded = true,
                        githubInstallationsCount = result.installationsCount,
                        githubLoading = false,
                        githubError = null,
                    )
                }
            }.onFailure { err ->
                if (err is kotlinx.coroutines.CancellationException) return@onFailure
                val msg = when {
                    err.message?.contains("githubAuthorizationExpired") == true ->
                        "GitHub authorization expired. Please sign in again."
                    err.message?.contains("Unable to resolve host", true) == true ||
                        err.message?.contains("timeout", true) == true ->
                        "Could not reach GitHub. Check your internet connection and tap Retry."
                    else -> err.message ?: "Failed to load repositories from GitHub"
                }
                _uiState.update {
                    it.copy(
                        githubLoading = false,
                        githubReposLoaded = true,
                        githubError = msg,
                    )
                }
            }
        }
    }

    fun clearCloneError() {
        _uiState.update { it.copy(cloneError = null) }
    }

    fun cloneGitHubRepository(repositoryUrl: String, displayName: String) {
        val normalizedUrl = VaultCatalogStore.normalizeGitHubRepositoryUrl(repositoryUrl)
        if (normalizedUrl == null) {
            val msg = "Enter a GitHub repository URL (e.g. https://github.com/owner/repo or owner/repo)"
            _uiState.update { it.copy(cloneError = msg) }
            showSnackbar(msg)
            return
        }
        viewModelScope.launch {
            flushEditorNow()
            cloneCancelled = false
            val label = displayName.trim().ifEmpty { normalizedUrl.substringAfterLast('/').removeSuffix(".git") }
            val vaultId = "git-${VaultCatalogStore.slugifyAlias(label).ifEmpty { UUID.randomUUID().toString().take(8) }}"
            val targetDir = File(appFilesRoot, "Git Vaults/$vaultId")

            _uiState.update {
                it.copy(
                    cloneError = null,
                    cloneProgress = md.tolaria.android.core.git.CloneProgress("Connecting to GitHub…", 0, 0),
                )
            }

            // Refresh GitHub session token if needed before cloning
            val refreshedSession = _uiState.value.githubSession?.let { sess ->
                val clientId = if (sess.provider == "github-app") BuildConfig.GITHUB_APP_CLIENT_ID else BuildConfig.GITHUB_LEGACY_CLIENT_ID
                runCatching { githubAuth.refreshSessionIfNeeded(sess, clientId) }.getOrDefault(sess).also { updated ->
                    if (updated != sess) {
                        withContext(Dispatchers.IO) { githubSessionStore.save(updated) }
                        _uiState.update { it.copy(githubSession = updated) }
                    }
                }
            }
            val token = refreshedSession?.accessToken

            val cloneRes = runCatching {
                gitEngine.cloneShallow(
                    repositoryUrl = normalizedUrl,
                    targetDir = targetDir,
                    token = token,
                    onProgress = { prog -> _uiState.update { it.copy(cloneProgress = prog) } },
                    isCancelled = { cloneCancelled },
                )
            }
            _uiState.update { it.copy(cloneProgress = null) }
            cloneRes.onSuccess {
                val managed = ManagedGitVault(
                    id = vaultId,
                    label = label,
                    repositoryUrl = normalizedUrl,
                    alias = VaultCatalogStore.slugifyAlias(label),
                )
                val nextCatalog = withContext(Dispatchers.IO) { catalogStore.registerGitVault(managed, activate = true) }
                _uiState.update {
                    it.copy(
                        catalog = nextCatalog,
                        overlay = ActiveOverlay.None,
                        overlayStack = emptyList(),
                        cloneError = null,
                    )
                }
                nextCatalog.activeSummary()?.let { openVaultInternal(it) }
                showSnackbar("Cloned $label")
            }.onFailure { err ->
                val rawMsg = err.message.orEmpty()
                val friendly = when {
                    cloneCancelled -> "Clone cancelled"
                    rawMsg.contains("not authorized", true) || rawMsg.contains("401") || rawMsg.contains("403") ->
                        "Access denied. Sign in with GitHub and grant the Tolaria GitHub App access to this repository in GitHub settings."
                    rawMsg.contains("not found", true) || rawMsg.contains("404") ->
                        "Repository not found (or private without GitHub App access). Check the URL and repository permissions."
                    else -> "Clone failed: ${rawMsg.ifBlank { "Check your internet connection and try again." }}"
                }
                _uiState.update { it.copy(cloneError = if (cloneCancelled) null else friendly) }
                showSnackbar(friendly)
            }
        }
    }

    fun cancelClone() {
        cloneCancelled = true
    }

    fun commitLocalAndOptionalSync(message: String, syncAfter: Boolean) {
        val active = _uiState.value.catalog.activeSummary() ?: return
        if (!active.isGit) return
        val dir = catalogStore.vaultDirectory(active)
        viewModelScope.launch {
            if (!flushEditorNow()) return@launch
            val author = GitAuthor(_uiState.value.githubSession?.login ?: "Tolaria", "mobile@tolaria.md")
            val commitRes = runCatching { gitEngine.commitLocal(dir, message, author) }
            commitRes.onFailure { err ->
                showSnackbar("Commit failed: ${err.message}")
                return@launch
            }
            val commitId = commitRes.getOrThrow()
            syncLedger.markLocalCommitted(active.id, commitId)
            _uiState.update { it.copy(syncRecord = syncLedger.get(active.id)) }
            popOverlay()
            if (syncAfter) {
                triggerManualSync()
            } else {
                showSnackbar("Committed locally (${commitId.take(7)})")
            }
        }
    }

    fun triggerManualSync() {
        val active = _uiState.value.catalog.activeSummary() ?: return
        if (!active.isGit) {
            pushOverlay(ActiveOverlay.SyncStatus)
            return
        }
        val dir = catalogStore.vaultDirectory(active)
        viewModelScope.launch {
            if (_uiState.value.isSyncing) return@launch
            flushEditorNow()
            val dirty = withContext(Dispatchers.IO) { gitEngine.hasUncommittedChanges(dir) }
            if (dirty && !_uiState.value.settings.autoGit) {
                // Manual Git refuses dirty sync before contacting GitHub; open Commit & Sync sheet (V17)
                pushOverlay(ActiveOverlay.CommitAndSync)
                return@launch
            }
            performSyncInternal(autoCheckpoint = _uiState.value.settings.autoGit)
        }
    }

    private suspend fun performSyncInternal(autoCheckpoint: Boolean): Boolean {
        val active = _uiState.value.catalog.activeSummary() ?: return false
        if (!active.isGit || _uiState.value.isSyncing) return false
        val dir = catalogStore.vaultDirectory(active)
        val capturedPending = syncLedger.get(active.id).pendingPaths

        _uiState.update { it.copy(isSyncing = true, editor = it.editor.copy(isFrozenForSync = true)) }
        val token = _uiState.value.githubSession?.let { sess ->
            runCatching { githubAuth.refreshSessionIfNeeded(sess, BuildConfig.GITHUB_APP_CLIENT_ID) }.getOrDefault(sess).accessToken
        }
        val author = GitAuthor(_uiState.value.githubSession?.login ?: "Tolaria", "mobile@tolaria.md")

        val outcomeRes = runCatching {
            gitEngine.sync(
                repoDir = dir,
                token = token,
                author = author,
                autoCheckpoint = autoCheckpoint,
                onPhase = { phase ->
                    syncLedger.updatePhase(active.id, phase)
                    _uiState.update { it.copy(syncRecord = syncLedger.get(active.id)) }
                },
            )
        }
        _uiState.update { it.copy(isSyncing = false, editor = it.editor.copy(isFrozenForSync = false)) }

        return outcomeRes.fold(
            onSuccess = { outcome ->
                when (outcome.kind) {
                    GitSyncOutcomeKind.DIVERGED -> {
                        syncLedger.markFailed(active.id, SyncFailureKind.CONFLICT)
                        _uiState.update {
                            it.copy(
                                syncRecord = syncLedger.get(active.id),
                                pendingConflictReview = outcome.conflictReview,
                            )
                        }
                        showSnackbar(
                            "Sync conflict needs review",
                            actionLabel = "Review",
                            onAction = {
                                outcome.conflictReview?.let { pushOverlay(ActiveOverlay.ConflictReview(it)) }
                            },
                        )
                        false
                    }
                    GitSyncOutcomeKind.SYNCED, GitSyncOutcomeKind.ALREADY_UP_TO_DATE -> {
                        syncLedger.acknowledgeSynced(active.id, capturedPending, outcome.commitId)
                        _uiState.update {
                            it.copy(syncRecord = syncLedger.get(active.id), pendingConflictReview = null)
                        }
                        if (outcome.workspaceChanged) openVaultInternal(active)
                        showSnackbar("${active.label} synced")
                        true
                    }
                }
            },
            onFailure = { err ->
                val kind = if (err.message?.contains("401") == true || err.message?.contains("auth", true) == true) {
                    SyncFailureKind.AUTHENTICATION
                } else SyncFailureKind.RETRY
                syncLedger.markFailed(active.id, kind)
                _uiState.update { it.copy(syncRecord = syncLedger.get(active.id)) }
                showSnackbar("Sync failed: ${err.message ?: "Check connection"}")
                false
            },
        )
    }

    fun resolveGitConflicts(review: GitConflictReview, choices: Map<String, ConflictChoice>) {
        val active = _uiState.value.catalog.activeSummary() ?: return
        val dir = catalogStore.vaultDirectory(active)
        viewModelScope.launch {
            val author = GitAuthor(_uiState.value.githubSession?.login ?: "Tolaria", "mobile@tolaria.md")
            val res = runCatching { gitEngine.resolveConflicts(dir, review, choices, author) }
            res.onSuccess { commitId ->
                syncLedger.markLocalCommitted(active.id, commitId)
                _uiState.update { it.copy(pendingConflictReview = null, syncRecord = syncLedger.get(active.id)) }
                popOverlay()
                openVaultInternal(active)
                performSyncInternal(autoCheckpoint = false)
            }.onFailure { err ->
                showSnackbar("Conflict resolution failed: ${err.message}")
            }
        }
    }

    // --- Settings & Privacy ---

    fun updateSettings(transform: (AppSettings) -> AppSettings) {
        val next = transform(_uiState.value.settings)
        posthog.setEnabled(next.analytics)
        crashReporter.setEnabled(next.crashReporting)
        if (next.autoGit) autoGitScheduler.startForegroundPolling() else autoGitScheduler.stopForegroundPolling()
        val diag = UpdateDiagnosticsFactory.create(
            BuildConfig.VERSION_NAME,
            BuildConfig.VERSION_CODE,
            BuildConfig.RUNNING_CHANNEL,
            next.updateChannel,
            BuildConfig.DISTRIBUTION,
        )
        _uiState.update { it.copy(settings = next, updateDiagnostics = diag) }
        viewModelScope.launch {
            withContext(Dispatchers.IO) { runCatching { settingsStore.write(next) } }
        }
    }

    fun setThemeMode(mode: ThemeMode) = updateSettings { it.copy(theme = mode) }
    fun setPalette(preset: ColorPalettePreset) = updateSettings { it.copy(palette = preset) }
    fun setEditorFont(font: EditorFontChoice) = updateSettings { it.copy(editorFont = font) }
    fun setEditorTextSize(sizeSp: Int) = updateSettings { it.copy(editorTextSizeSp = sizeSp.coerceIn(14, 24)) }
    fun setPreviewLines(lines: Int) = updateSettings { it.copy(previewLines = lines.coerceIn(1, 3)) }
    fun setShowThumbnails(show: Boolean) = updateSettings { it.copy(showThumbnails = show) }
    fun setAutoGit(enabled: Boolean) = updateSettings { it.copy(autoGit = enabled) }
    fun setAnalyticsConsent(enabled: Boolean) = updateSettings { it.copy(analytics = enabled) }
    fun setCrashReportingConsent(enabled: Boolean) = updateSettings { it.copy(crashReporting = enabled) }
    fun setReleaseChannel(channel: ReleaseChannel) = updateSettings { it.copy(updateChannel = channel) }

    fun toggleDrawerSectionCollapse(sectionId: String) {
        _uiState.update {
            val next = if (sectionId in it.collapsedDrawerSections) it.collapsedDrawerSections - sectionId else it.collapsedDrawerSections + sectionId
            it.copy(collapsedDrawerSections = next)
        }
    }

    fun toggleFolderExpanded(folderPath: String) {
        _uiState.update {
            val next = if (folderPath in it.expandedFolders) it.expandedFolders - folderPath else it.expandedFolders + folderPath
            it.copy(expandedFolders = next)
        }
    }

    fun toggleShowHiddenTypes() {
        _uiState.update { it.copy(showHiddenTypes = !it.showHiddenTypes) }
    }

    // --- Overlays & Feedback ---

    fun pushOverlay(overlay: ActiveOverlay) {
        _uiState.update { state ->
            val stack = if (state.overlay != ActiveOverlay.None) state.overlayStack + state.overlay else state.overlayStack
            state.copy(overlay = overlay, overlayStack = stack, drawerOpen = false)
        }
    }

    fun popOverlay() {
        _uiState.update { state ->
            val prev = state.overlayStack.lastOrNull() ?: ActiveOverlay.None
            val nextStack = if (state.overlayStack.isNotEmpty()) state.overlayStack.dropLast(1) else emptyList()
            state.copy(overlay = prev, overlayStack = nextStack)
        }
    }

    fun closeAllOverlays() {
        _uiState.update { it.copy(overlay = ActiveOverlay.None, overlayStack = emptyList()) }
    }

    fun showSnackbar(message: String, actionLabel: String? = null, onAction: (() -> Unit)? = null) {
        _uiState.update { it.copy(snackbar = SnackbarFeedback(message = message, actionLabel = actionLabel, onAction = onAction)) }
    }

    fun clearSnackbar() {
        _uiState.update { it.copy(snackbar = null) }
    }

    fun onAppBackgrounded(context: Context) {
        viewModelScope.launch { flushEditorNow() }
        AutoGitScheduler.enqueueDeferredAutoSync(context, _uiState.value.settings.autoGit)
    }

    fun vaultRootForCurrent(): File? =
        _uiState.value.catalog.activeSummary()?.let { catalogStore.vaultDirectory(it) }

    // --- Command Palette Dispatcher ---

    fun executeCommand(commandId: String) {
        closeAllOverlays()
        val note = _uiState.value.selectedNote
        when {
            commandId == "nav.quick_open" -> startSearch()
            commandId == "nav.inbox" -> selectScope(CollectionScope.Inbox)
            commandId == "nav.all_notes" -> selectScope(CollectionScope.AllNotes)
            commandId == "nav.favorites" -> selectScope(CollectionScope.Favorites)
            commandId == "nav.archive" -> selectScope(CollectionScope.Archive)
            commandId == "nav.trash" -> selectScope(CollectionScope.Trash)
            commandId == "nav.files" -> pushOverlay(ActiveOverlay.FilesBrowser)
            commandId == "nav.tasks" -> pushOverlay(ActiveOverlay.Checklists)
            commandId == "nav.shared" -> pushOverlay(ActiveOverlay.SharedWithMe)
            commandId == "nav.types" -> pushOverlay(ActiveOverlay.ManageTypes)
            commandId == "nav.back" -> navigateBackInHistory()
            commandId == "nav.forward" -> navigateForwardInHistory()
            commandId.startsWith("nav.type:") -> {
                val typeName = commandId.removePrefix("nav.type:")
                val label = NoteLibraryEngine.pluralizeTypeLabel(typeName, _uiState.value.snapshot?.typeDefinitions?.get(typeName)?.label)
                selectScope(CollectionScope.TypeScope(typeName, label))
            }
            commandId.startsWith("note.create_type:") -> {
                val typeName = commandId.removePrefix("note.create_type:")
                createNewNote(explicitDefaults = CreateNoteDefaults(type = typeName))
            }
            commandId == "note.new" -> createNewNote()
            commandId == "note.template" -> pushOverlay(ActiveOverlay.CreateFromTemplate)
            commandId == "note.new_in_folder" -> {
                val folder = (_uiState.value.activeScope as? CollectionScope.FolderScope)?.folderPath
                createNewNote(explicitDefaults = CreateNoteDefaults(folderPath = folder))
            }
            commandId == "note.new_type" -> pushOverlay(ActiveOverlay.TypeEditor(null))
            commandId == "note.new_view" -> pushOverlay(ActiveOverlay.ViewEditor(null))
            commandId == "note.new_folder" -> pushOverlay(ActiveOverlay.FolderCreate(null))
            commandId == "note.save" -> viewModelScope.launch { if (flushEditorNow()) showSnackbar("Saved") }
            commandId == "note.undo" -> undoLastWorkspaceEdit()
            commandId == "note.redo" -> redoLastWorkspaceEdit()
            commandId == "note.find" -> pushOverlay(ActiveOverlay.FindReplace)
            commandId == "note.replace" -> pushOverlay(ActiveOverlay.FindReplace)
            commandId == "note.favorite" && note != null -> applyWorkspaceEdit(WorkspaceEdit.ToggleFavorite(note.id), if (note.favorite) "Removed from Favorites" else "Added to Favorites")
            commandId == "note.organize" && note != null -> applyWorkspaceEdit(WorkspaceEdit.SetOrganized(note.id, !note.organized), if (note.organized) "Moved to Inbox" else "Marked organized")
            commandId == "note.archive" && note != null -> applyWorkspaceEdit(WorkspaceEdit.SetArchived(note.id, !note.archived), if (note.archived) "Restored" else "Archived")
            commandId == "note.neighborhood" && note != null -> pushOverlay(ActiveOverlay.Neighborhood(note.id))
            commandId == "note.history" && note != null -> openVersionHistory(note.id)
            commandId == "note.share" && note != null -> pushOverlay(ActiveOverlay.ShareCopy(note.id))
            commandId == "note.publish" && note != null -> pushOverlay(ActiveOverlay.PublishLink(note.id))
            commandId == "note.file_details" && note != null -> pushOverlay(ActiveOverlay.FileDetails(note.id))
            commandId == "note.rename" && note != null -> pushOverlay(ActiveOverlay.RenameNote(note.id))
            commandId == "note.rename_to_title" -> renameSelectedNoteToTitle()
            commandId == "note.move_folder" && note != null -> pushOverlay(ActiveOverlay.MoveNote(note.id))
            commandId == "note.delete" && note != null -> moveNotesToTrash(listOf(note.id))
            commandId == "view.toggle_raw" -> setEditorMode(if (_uiState.value.editor.mode == EditorViewMode.RAW) EditorViewMode.RICH else EditorViewMode.RAW)
            commandId == "view.toggle_properties" -> toggleInspector()
            commandId == "view.outline" -> pushOverlay(ActiveOverlay.Outline)
            commandId == "view.backlinks" && note != null -> pushOverlay(ActiveOverlay.Neighborhood(note.id))
            commandId == "view.editor_only" -> setTabletPaneMode(TabletPaneMode.EDITOR_ONLY)
            commandId == "view.editor_list" -> setTabletPaneMode(TabletPaneMode.LIST_AND_EDITOR)
            commandId == "view.all_panes" -> setTabletPaneMode(TabletPaneMode.ALL_PANES)
            commandId == "view.customize_list" -> pushOverlay(ActiveOverlay.CustomizeList)
            commandId == "view.width_normal" -> applyWorkspaceEdit(WorkspaceEdit.SetDefaultNoteWidth(NoteWidth.NORMAL), "Default width: Normal")
            commandId == "view.width_wide" -> applyWorkspaceEdit(WorkspaceEdit.SetDefaultNoteWidth(NoteWidth.WIDE), "Default width: Wide")
            commandId == "view.move_up" -> {
                val vid = (_uiState.value.activeScope as? CollectionScope.SavedViewScope)?.viewId ?: return
                applyWorkspaceEdit(WorkspaceEdit.MoveView(vid, MoveDirection.UP))
            }
            commandId == "view.move_down" -> {
                val vid = (_uiState.value.activeScope as? CollectionScope.SavedViewScope)?.viewId ?: return
                applyWorkspaceEdit(WorkspaceEdit.MoveView(vid, MoveDirection.DOWN))
            }
            commandId == "settings.switch_vault" -> pushOverlay(ActiveOverlay.VaultSwitcher)
            commandId == "settings.sync" -> triggerManualSync()
            commandId == "settings.reload" -> reloadVaultFromDisk()
            commandId == "settings.account" -> pushOverlay(ActiveOverlay.Account)
            commandId == "settings.shortcuts" -> pushOverlay(ActiveOverlay.KeyboardShortcuts)
            commandId == "settings.open" -> pushOverlay(ActiveOverlay.Settings)
        }
    }
}
