import SwiftUI
import TolariaGit

enum PhonePage: Hashable {
    case list
    case editor
}

enum Presentation: String, Identifiable {
    case settings, vaults, search, commands, sync, create, newType
    var id: String { rawValue }
}

@Observable @MainActor
final class Workspace {
    let home = URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true).standardizedFileURL
    var catalog = VaultLibrary(vaults: [], active: nil)
    private(set) var libraryRevision = UUID()
    var library = Library(notes: []) { didSet { libraryRevision = UUID() } }
    var listPreferences = VaultListPreferences()
    var iconPreviews = [URL: CGImage]()
    var folders: [String] = []
    var assets: [String] = []
    @ObservationIgnored var indexedAssets = [FolderIndex.Resource]()
    var definitions: [String: TypeDefinition] = [:]
    let account = GitHubAccount()
    var scope = CollectionScope.inbox
    private(set) var collectionChoice = UUID()
    var showArchived = false
    var history = NavigationHistory()
    var recents = SearchRecents()
    var pages: [PhonePage] = [.list]
    private(set) var layoutRequest = UUID()
    var columns = NavigationSplitViewVisibility.doubleColumn { didSet { layoutRequest = UUID() } }
    var presented: Presentation?
    var editor: EditorSession?
    struct ReadRetry {
        let vault: String
        let path: String
        let query: String
    }

    var failedRead: ReadRetry?
    var failed: String? {
        didSet { if failed != "mobile.editor.readFailed" { failedRead = nil } }
    }
    var loading = true
    var startup: StartupSession?
    @ObservationIgnored var pendingCache: Task<Void, Never>?
    @ObservationIgnored let listRequests = ListRequests()
    var busy = false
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
    var foreground = true
    var retries = 0
    @ObservationIgnored var idle: Task<Void, Never>?
    var disk: VaultDisk?
    var operations: VaultOperations?
    var feedback: VaultFeedback?
    var lastOperation: VaultChange? {
        didSet { feedback = nil }
    }
    let background = BackgroundSave()
    @ObservationIgnored var openPanels = Set<UUID>()
    @ObservationIgnored var saveAsset: (() -> Void)?
    var incoming: NoteLink?
    var linkedAsset: AssetReference?
    var savedViews = [SavedView]()
    var viewState = SavedViewState()
    var review: LinkedConflictReview? {
        didSet { reviewID = UUID() }
    }
    private(set) var reviewID = UUID()
    var syncing = false
    var fileAction: FileAction?
    @ObservationIgnored var pendingCommand: (() -> Void)?
    @ObservationIgnored var store: VaultStore?

    init() { state = MobileState(home: home) }

    var active: Vault? { catalog.active }
    var selected: Note? { editor?.note }
}

extension Workspace {
    var rows: [Note] {
        if case .view = scope { return currentView?.rows(in: library) ?? [] }
        if case .type(let name) = scope {
            return typeCatalog.rows(name, in: library.notes, archived: showArchived)
        }
        return library.members(of: scope, archived: showArchived)
    }

    func start() async {
        guard store == nil else { return }
        guard let source = Bundle.main.url(forResource: "starter-vault", withExtension: nil) else {
            failed = "mobile.vaults.catalogFailed"
            loading = false
            return
        }
        await state.restore()
        let legacyLabel = UserDefaults.standard.string(forKey: "tolaria.workspace.label")
        let store = VaultStore(home: home, starter: source, legacyLabel: legacyLabel)
        self.store = store
        do {
            try await recoverActiveCheckout()
            try await prepareStartup(store.start())
        } catch {
            failed = "mobile.vaults.catalogFailed"
            if let stored = try? VaultCatalogFile(home: home).read()?.library(home: home) {
                reset(to: VaultLibrary(vaults: stored.vaults, active: nil))
            } else {
                self.store = nil
            }
        }
        loading = false
        processIncomingLink()
    }

    func perform(
        _ failure: String = "mobile.vaults.saveFailed", recovering conflict: EditorSession? = nil,
        transferring: Bool = false,
        _ action: @escaping @MainActor () async throws -> Void
    ) {
        guard !busy, editor?.finishComposition() != false else { return }
        busy = true
        let editing = editor
        editing?.suspended = !transferring
        operation = Task {
            defer {
                editing?.suspended = false
                operation = nil
                busy = false
                resumeNavigation()
            }
            do {
                try await settle(editing, recovering: conflict)
                try Task.checkCancellation()
                try await run(action, during: transferring ? editing : nil)
            } catch is CancellationError {
                return
            } catch let error as GitHubError {
                failed = error.messageKey
            } catch {
                if editor?.failed == true { pages = [.list, .editor] }
                failed = editor?.failed == true ? "mobile.vaults.saveFailed" : failure
            }
        }
    }

    private func run(
        _ action: @MainActor () async throws -> Void, during transfer: EditorSession?
    ) async throws {
        transfer?.beginTransfer()
        do {
            try await action()
        } catch {
            try await transfer?.endTransfer()
            throw error
        }
        try await transfer?.endTransfer()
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

    private func settle(_ editing: EditorSession?, recovering conflict: EditorSession?) async throws {
        if let conflict {
            guard editing === conflict else { throw WorkspaceFileError.externalChange }
            try await conflict.keepBoth()
        } else {
            try await editing?.flush()
        }
    }

    func load(_ catalog: VaultLibrary) async throws {
        guard let vault = catalog.active else {
            reset(to: catalog)
            return
        }
        let prepared = try await VaultOpening.prepare(vault, replacing: active, home: home)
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
        let replayed = await store?.recoveredPaths(for: vault) ?? []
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
        pendingCommand = nil
        failedRead = nil
        idle?.cancel()
        review = nil
        gitReview = nil
        uploadReview = nil
        commitDraft = ""
        versions = []
        progress = nil
        history = NavigationHistory()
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
        if busy { listRequests.visit { $0.show(destination, archived: archived) }; return }
        perform { [self] in
            try await discardPristine()
            editor = nil
            scope = destination
            collectionChoice = UUID()
            showArchived = archived
            history.visit(Location(scope: scope, path: nil, archived: archived))
            presented = nil
            withAnimation { pages = [.list] }
        }
    }

    func open(_ note: Note, query: String = "") {
        if busy {
            listRequests.open(note, query: query, in: self)
            return
        }
        perform("mobile.editor.readFailed") { [self] in
            guard let vault = active else { return }
            do {
                try await read(note)
            } catch {
                failedRead = ReadRetry(vault: vault.id, path: note.path, query: query)
                throw error
            }
            rememberVisit(note.path, query: query)
        }
    }

    func read(_ note: Note) async throws {
        guard let disk else { return }
        if selected?.path == note.path {
            presented = nil
            withAnimation { pages = [.list, .editor] }
            return
        }
        let source = try await disk.read(note.path)
        try await discardPristine()
        let exact = Note(path: note.path, source: source, modified: note.modified, created: note.created)
        if !exact.source.utf8.elementsEqual(note.source.utf8) { replace(exact) }
        display(EditorSession(note: exact, disk: disk))
    }

    func display(_ session: EditorSession, reveal: Bool = true) {
        let vaultID = active?.id
        let editorID = session.id
        session.didSave = { [weak self] note, change in
            guard let self, active?.id == vaultID, editor?.id == editorID else { return }
            if let change { self.lastOperation = change }
            self.replace(note)
            self.markChanged([note.path])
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

    func leaveEditor() {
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
        library = library.removing(note)
        markChanged([note.path])
        updateStartupList()
        self.editor = nil
    }

}

extension Workspace {
    func travel(backward: Bool) {
        perform("mobile.editor.readFailed") { [self] in
            let leaving = selected?.path
            var proposed = history
            guard let target = backward ? proposed.back() : proposed.forward() else { return }
            if let path = target.path, let note = library[path] {
                try await read(note)
            } else {
                try await discardPristine()
                editor = nil
                pages = [.list]
            }
            if let leaving, library[leaving] == nil {
                proposed.reconcile(moved: [:], deleted: [leaving])
            }
            scope = target.scope
            showArchived = target.archived
            history = proposed
        }
    }
}
