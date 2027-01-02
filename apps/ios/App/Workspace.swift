import SwiftUI
import TolariaGit

enum PhonePage: Hashable { case list, editor }

enum Presentation: String, Identifiable {
    case settings, vaults, search, commands, sync, create, newType, newView
    var id: String { rawValue }
}

@Observable @MainActor
final class Workspace {
    let home = URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true).standardizedFileURL
    var catalog = VaultLibrary(vaults: [], active: nil)
    private(set) var libraryRevision = UUID()
    var library = Library(notes: []) { didSet { libraryRevision = UUID() } }
    var listPreferences = VaultListPreferences()
    @ObservationIgnored var tabletList: TabletListSelection?
    var tabletReveal: String?
    var iconPreviews = [URL: CGImage]()
    var folders: [String] = []
    private(set) var assetRevision = UUID()
    var assets: [String] = [] { didSet { assetRevision = UUID() } }
    @ObservationIgnored var indexedAssets = [FolderIndex.Resource]()
    var definitions: [String: TypeDefinition] = [:]
    let account = GitHubAccount()
    var scope = CollectionScope.inbox
    private(set) var collectionChoice = UUID()
    var showArchived = false
    var history = NavigationHistory()
    var recents = SearchRecents()
    var pages: [PhonePage] = [.list]
    @ObservationIgnored var splitEditor = false
    var workspaceSheets = Set<UUID>()
    private(set) var layoutRequest = UUID()
    var columns = NavigationSplitViewVisibility.doubleColumn { didSet { layoutRequest = UUID() } }
    @ObservationIgnored var createMenuStorage = false {
        didSet { if !createMenuStorage { browseComposeAnchor = nil } }
    }
    @ObservationIgnored var composeAnchor: CGRect?
    @ObservationIgnored var browseComposeAnchor: CGRect?
    @ObservationIgnored var welcomeStepStorage: WelcomeTourStep?
    @ObservationIgnored var presentedStorage: Presentation?

    func didChangePresented(from oldValue: Presentation?, to newValue: Presentation?) {
        if newValue != nil { createMenuOpen = false }
        settingsVisit = UUID()
        if newValue == .commands { editor?.tools.editingBeforePalette = editor?.focused == true }
        if newValue == .sync { conflicts.hide() }
        if newValue != nil || oldValue == .search { cancelNoteSelection() }
    }
    private(set) var readRequest: NoteReadRequest?
    var editor: EditorSession?
    var replacingDraft: DraftReplacement?
    var failedRead: ReadRetry?
    var failedWrite: ListWrite?
    var failed: String? {
        didSet {
            failedWrite = nil
            if failed != "mobile.editor.readFailed" { failedRead = nil }
        }
    }
    var loading = true
    var startup: StartupSession?
    var startupFailure: StartupFailure?
    @ObservationIgnored var starting = false
    @ObservationIgnored var pendingCache: Task<Void, Never>?
    @ObservationIgnored let listRequests = ListRequests()
    @ObservationIgnored let automaticNames = AutomaticNaming()
    enum Activity { case standard, finishingEdit, creatingNote, preparingUpdate }
    private var activity: Activity?
    var busy: Bool { activity != nil }
    var finishingEdit: Task<Void, Never>? { activity == .finishingEdit ? operation : nil }
    var creatingNote: Bool { activity == .creatingNote }
    var preparingUpdate: Bool { activity == .preparingUpdate }
    @ObservationIgnored private var departing = false
    var linked = false
    let git = GitClient()
    let state: MobileState
    var uploadReview: PendingUpload?
    var gitReview: GitReview?
    var versions: [GitConflictPreview] = []
    var operation: Task<Void, Never>?
    var progress: GitProgress?
    var progressID: UUID?
    var cloning = false
    var commitDraft = ""
    private(set) var settingsVisit = UUID()
    var foreground = true {
        didSet { if !foreground { settingsVisit = UUID() } }
    }
    var retries = 0
    @ObservationIgnored var idle: Task<Void, Never>?
    var disk: VaultDisk?
    var operations: VaultOperations?
    var feedback: VaultFeedback?
    var lastOperation: VaultChange? { didSet { feedback = nil } }
    let background = BackgroundSave()
    var openPanels = Set<UUID>()
    @ObservationIgnored var deferredRefresh = DeferredEditorRefresh()
    var saveAsset: (() -> Void)?
    var incoming: NoteLink?
    @ObservationIgnored private var draftLink = DraftLinkRecovery()
    var linkedAsset: AssetReference? {
        didSet { if linkedAsset != nil { cancelNoteSelection() } }
    }
    var savedViews = [SavedView]()
    var viewState = SavedViewState()
    var review: LinkedConflictReview? {
        didSet { reviewID = UUID() }
    }
    private(set) var reviewID = UUID()
    var conflicts = ConflictNotices()
    var syncing = false
    var fileAction: FileAction? {
        didSet {
            if fileAction != nil {
                createMenuOpen = false
                cancelNoteSelection()
            }
        }
    }
    @ObservationIgnored var pendingCommand: (() -> Void)?
    @ObservationIgnored var store: VaultStore?

    var active: Vault? { catalog.active }
    var selected: Note? { editor?.note }
    init() { state = MobileState(home: home) }
}

extension Workspace {
    func perform(
        _ failure: String = "mobile.vaults.saveFailed", recovering recovery: DraftRecovery? = nil,
        transferring: Bool = false, reading request: NoteReadRequest? = nil, activity: Activity = .standard,
        destination: NoteLink? = nil, naming: AutomaticNaming.Operation? = nil,
        _ action: @escaping @MainActor () async throws -> Void
    ) {
        guard !busy, editor?.finishComposition() != false else { return }
        self.activity = activity
        let retry = draftLink.begin(retryFor: recovery?.editor.id)
        readRequest = request
        automaticNames.moving = naming?.move
        let editing = editor
        editing?.suspended = !transferring && naming?.live != true
        operation = Task {
            defer {
                draftLink.finish(saveFailed: editing?.failed == true,
                                 navigationPending: listRequests.hasPendingNavigation)
                editing?.suspended = false
                operation = nil
                readRequest = nil
                automaticNames.moving = nil
                self.activity = nil
                resumeNavigation()
            }
            do {
                try await settle(editing, recovering: recovery)
                try Task.checkCancellation()
                try request?.check()
                try await run(action, during: transferring ? editing : nil)
                if let retry { resume(retry) }
            } catch is CancellationError {
                return
            } catch let error as GitHubError {
                failed = error.messageKey
            } catch {
                handleFailure(failure, destination: destination, request: request)
            }
        }
    }

    private func handleFailure(_ failure: String, destination: NoteLink?, request: NoteReadRequest?) {
        guard let editor, editor.failed else { failed = failure; return }
        pages = [.list, .editor]
        reportSaveFailure()
        guard let destination, let request, incoming == nil, !listRequests.hasPendingNavigation else { return }
        if (try? request.check()) != nil { draftLink.remember(destination, for: editor.id) }
    }

    private func resume(_ link: NoteLink) {
        guard !departing, incoming == nil, !listRequests.hasPendingNavigation else { return }
        incoming = link
    }

    private func resumeNavigation() {
        listRequests.preview.finish()
        if departing {
            departing = false
            if pages.last != .editor { leaveEditor() }
        }
        listRequests.resume(in: self)
        processIncomingLink()
    }

    private func settle(_ editing: EditorSession?, recovering recovery: DraftRecovery?) async throws {
        if let recovery, editing !== recovery.editor { throw WorkspaceFileError.externalChange }
        if let recovery, recovery.keepBoth {
            try await recovery.editor.keepBoth()
        } else {
            try await editing?.flush()
        }
    }

    func load(_ catalog: VaultLibrary, restoring: Bool = false) async throws {
        guard let vault = catalog.active else {
            reset(to: catalog)
            return
        }
        // Only a newly published selection needs rolling back after a failed read.
        let prepared: VaultOpening
        if restoring {
            prepared = try await VaultOpening.read(vault, home: home)
        } else {
            prepared = try await VaultOpening.prepare(vault, replacing: active ?? startupFailure?.vault, home: home)
        }
        let content = await Task.detached { Self.index(prepared.snapshot) }.value
        await install(vault, from: catalog, prepared: prepared, content: content)
    }

    func install(_ vault: Vault, from catalog: VaultLibrary, prepared: VaultOpening, content: Library) async {
        let prior = active?.id
        reset(to: catalog)
        disk = prepared.disk
        operations = prepared.operations
        lastOperation = prepared.change
        library = content
        useMetadata(prepared.snapshot)
        linked = prepared.linked
        let replayed = await store?.recoveredPaths(for: vault) ?? .empty
        if remoteVault { await state.history.recovered(prepared.change, in: vault.id, replaying: replayed) }
        resetSchedule()
        if library.members(of: .inbox).isEmpty { scope = .all }
        history.visit(Location(scope: scope, path: nil))
        if prior != vault.id {
            if prior != nil { state.telemetry.capture(.vaultSwitched) }
            state.telemetry.capture(.vaultOpened)
        }
    }

    func useMetadata(_ snapshot: VaultSnapshot) {
        listRequests.writes.reindexed()
        folders = snapshot.folders
        indexedAssets = snapshot.files.compactMap(FolderIndex.Resource.init)
        assets = indexedAssets.map(\.path)
        loadViews(snapshot.files)
        updateDefinitions()
        updateStartupList()
    }

    func updateDefinitions() {
        let types = library.notes.filter { $0.type == "Type" }.compactMap(TypeDefinition.init)
        definitions = Dictionary(types.map { ($0.name.folded, $0) }, uniquingKeysWith: { first, _ in first })
    }

    func reset(to catalog: VaultLibrary) {
        if startupFailure != nil { finishRecovery(in: catalog) }
        if readRequest?.waiting == true { readRequest?.cancel() }
        conflicts.hide()
        self.catalog = catalog
        iconPreviews.removeAll()
        loadListPreferences()
        editor = nil
        disk = nil
        operations = nil
        lastOperation = nil
        library = Library(notes: [])
        folders = []
        indexedAssets = []
        assets = []
        definitions = [:]
        savedViews = []
        viewState = SavedViewState()
        recents = SearchRecents()
        fileAction = nil
        linkedAsset = nil
        listRequests.clear()
        automaticNames.reset()
        pendingCommand = nil
        failedRead = nil
        failedWrite = nil
        idle?.cancel()
        review = nil
        gitReview = nil
        uploadReview = nil
        commitDraft = ""
        versions = []
        progress = nil
        history = NavigationHistory()
        tabletReveal = nil
        scope = .inbox
        showArchived = false
        pages = [.list]
        presented = nil
        linked = false
    }

    nonisolated static func index(_ snapshot: VaultSnapshot) -> Library {
        Library(notes: snapshot.files.compactMap { file in
            guard file.path.isMarkdownPath, let text = file.source else { return nil }
            return Note(path: file.path, source: text, modified: file.modified, created: file.created)
        }, assets: snapshot.files.map(\.path))
    }

    func show(_ destination: CollectionScope, archived: Bool = false) {
        if busy {
            readRequest?.cancel()
            listRequests.visit { $0.show(destination, archived: archived) }
            return
        }
        // A bare phone sidebar has no draft to flush or split-view note to load.
        if pages.isEmpty, tabletList == nil, editor == nil, !departing, presented == nil,
           incoming == nil, listRequests.writes.isEmpty, !listRequests.hasPendingNavigation {
            revealCollection(destination, archived: archived)
            withAnimation { pages = [.list] }
            history.visit(Location(scope: destination, path: nil, archived: archived))
            return
        }
        let request = tabletList.map { _ in NoteReadRequest() }
        perform(request == nil ? "mobile.vaults.saveFailed" : "mobile.editor.readFailed", reading: request) { [self] in
            try await discardPristine()
            try request?.check()
            if let editor { history.remember(editor.visitPosition, for: editor.note.path) }
            try await selectCollection(destination, archived: archived)
        }
    }

    func revealCollection(_ destination: CollectionScope, archived: Bool) {
        scope = destination
        showArchived = archived
        collectionChoice = UUID()
    }

    func display(_ session: EditorSession, reveal: Bool = true) {
        let vaultID = active?.id
        let editorID = session.id
        session.didSave = { [weak self] note, change in
            guard let self, active?.id == vaultID, editor?.id == editorID else { return }
            self.draftLink.saved()
            if let change { self.lastOperation = change }
            self.replace(note)
            self.markChanged([note.path])
            self.automaticNames.saved(note, in: self)
        }
        editor = session
        guard reveal else { return }
        presented = nil
        withAnimation { pages = [.list, .editor] }
    }

    func replace(_ note: Note) {
        let definitionChanged = note.type == "Type" || library[note.path]?.type == "Type"
        library = library.replacing(note)
        if definitionChanged { updateDefinitions() }
        updateStartupList()
    }

    // Only the stack writes through this binding. A pane shortcut or a
    // refresh can also shorten the path without closing the current note.
    func changePhonePath(_ path: [PhonePage]) {
        let previous = pages
        pages = path
        guard path.count < previous.count else { return }
        cancelNoteSelection()
        if previous.last == .editor { leaveEditor() }
    }

    private func leaveEditor() {
        draftLink = DraftLinkRecovery()
        guard editor != nil else { return }
        guard !busy else { departing = true; return }
        perform { [self] in
            do {
                try await discardPristine()
                editor = nil
                history.visit(Location(scope: scope, path: nil, archived: showArchived))
            } catch {
                pages = [.list, .editor]
                throw error
            }
        }
    }

    func discardPristine() async throws {
        guard let editor, editor.pristine else { return }
        let note = editor.note
        guard let operations else { throw WorkspaceFileError.externalChange }
        try await recoverOperations()
        let change = try await operations.discard(note)
        guard change.deleted.contains(note.path) else { throw WorkspaceFileError.externalChange }
        lastOperation = change
        history.reconcile(moved: [:], deleted: change.deleted)
        if scope == .neighborhood(note.path) { revealCollection(.all, archived: false) }
        library = library.removing(note)
        markChanged([note.path])
        updateStartupList()
        self.editor = nil
    }
}
