import Foundation

enum VaultBulkAction: Sendable {
    case organize, archive, restore, delete
}

struct VaultRevisionRequest: Sendable {
    let path: String
    let before: String
    let after: String
    var creation: Note?
    var title: String?
    var removedRelationship = false
    var literal = false
    private(set) var displayChange: PreferenceRevision?

    static func property(
        _ note: Note, key: String, to value: String, kind: InspectorKind, preferences: VaultListPreferences? = nil
    ) throws -> Self {
        let after = try note.setting(key, to: value, kind: kind)
        var request = Self(path: note.path, before: note.source, after: after)
        if NoteHeader.canonical(key) == "title" {
            let title = value.trimmingCharacters(in: .whitespacesAndNewlines)
            request.title = title.isEmpty ? nil : title
        }
        guard let preferences else { return request }
        // Overrides use the exact spelling written to YAML, including any canonicalization.
        guard let saved = note.revised(source: after, modified: note.modified).property(key) else {
            throw NotePropertyError.unsafeReplacement
        }
        let edit = PropertyDisplayEdit(key: saved.name, kind: kind)
        if edit.changes(preferences) {
            request.displayChange = try PreferenceRevision(preferences, preferences.applying(edit))
        }
        return request
    }
}

enum VaultOperation: Sendable {
    case savedView(ViewEdit)
    case editType(TypeMutation)
    case favorites(FavoriteMutation)
    case createFolder(path: String)
    case move(from: String, destination: String, preview: PreparedFile? = nil)
    case moveNotes(paths: [String], folder: String)
    case delete(path: String, preview: PreparedFile? = nil, expected: Data? = nil)
    case revision(VaultRevisionRequest)
    case bulk(paths: [String], action: VaultBulkAction)

    static func move(from source: String, to destination: String, preview: PreparedFile? = nil) -> Self {
        .move(from: source, destination: destination, preview: preview)
    }

    static func literal(path: String, before: String, after: String) -> Self {
        .revision(VaultRevisionRequest(path: path, before: before, after: after, literal: true))
    }

    static func revise(path: String, before: String, after: String) -> Self {
        .revision(VaultRevisionRequest(path: path, before: before, after: after))
    }

    static func updateTitle(_ note: Note, to value: String, kind: InspectorKind) throws -> Self {
        .revision(try .property(note, key: "title", to: value, kind: kind))
    }

    static func removeRelationship(from note: Note, group: InspectorRelationship, index: Int) throws -> Self {
        guard InspectorSnapshot(note: note).group(for: group.key) == group else {
            throw WorkspaceFileError.externalChange
        }
        let updated = try note.setting(group.key, to: group.removing(index))
        return .revision(VaultRevisionRequest(path: note.path, before: note.source, after: updated,
                                              removedRelationship: true))
    }

    static func relationship(_ change: RelationshipCreation) -> Self {
        let revision = VaultRevisionRequest(path: change.source.path, before: change.source.source,
                                            after: change.content, creation: change.target)
        return .revision(revision)
    }
}

/// Publication succeeded. A caller may resume this record but must never
/// construct a second operation, even if a refresh already finished it.
struct InterruptedSubmission: Error {
    let record: UUID
}

struct VaultChange: Sendable {
    let moved: [String: String]
    let deleted: Set<String>
    var changedPaths: Set<String>
    var canUndo: Bool
    var canRedo: Bool
    var preferencesUpdated = false
    var restoredNote: String?
    var recoveredStorage = false
    var resumedAction = false
    var completedSubmission: UUID?
    var rolledBackSubmission: UUID?
    var trashRevision: UUID?
    var relocatedContent: Data?
    var relocationEdits: [VaultRevision] = []
    var singleRevision: VaultRevision?
    var submittedFlags: [VaultRevision] = []
    var noteRemovalPaths: Set<String> = []
    var localFlags: [ListNoteReadback] = []
    var localFlag: ListNoteReadback? { localFlags.count == 1 ? localFlags.first : nil }
    var needsRefresh: Bool { recoveredStorage || !changedPaths.isEmpty }
}

/// One durable edit history per managed vault. No editor or navigation state is retained here.
actor VaultOperations {
    let root: URL
    let home: URL
    private let alias: String?
    private let afterStep: @Sendable (Int) throws -> Void

    init(root: URL, home: URL, alias: String? = nil, afterStep: @escaping @Sendable (Int) throws -> Void = { _ in }) {
        self.root = root
        self.home = home
        self.alias = alias
        self.afterStep = afterStep
    }

    @discardableResult
    func perform(
        _ action: VaultOperation, expecting snapshot: VaultSnapshot, trackSubmission: Bool = false
    ) throws -> VaultChange {
        try coordinate { history in
            let catalog = try VaultOperationCatalog(snapshot, root: history.store.root, alias: alias)
            return try history.submit(action, catalog: catalog, tracking: trackSubmission)
        }
    }

    @discardableResult
    func perform(_ flag: PreparedFlag) throws -> VaultChange {
        try perform(.flags(flag))
    }

    @discardableResult
    func perform(_ edit: PreparedListEdit) throws -> VaultChange {
        try coordinate { try $0.submit(edit) }
    }

    func customize(from prior: VaultListPreferences, to updated: VaultListPreferences) throws -> VaultChange {
        let edit = try PreferenceRevision(prior, updated)
        return try coordinate { try $0.customize(edit) }
    }

    func discard(_ note: Note) throws -> VaultChange {
        try coordinate { try $0.discard(note) }
    }

    func create(_ notes: [Note]) throws -> VaultChange {
        try coordinate { try $0.create(notes) }
    }

    func createRestoredCopy(_ note: Note) throws -> VaultChange {
        try coordinate { try $0.create([note], restoredPath: note.path) }
    }

    @discardableResult
    func undo() throws -> VaultChange {
        try coordinate { try $0.repeatAction(undo: true) }
    }

    @discardableResult
    func redo() throws -> VaultChange {
        try coordinate { try $0.repeatAction(undo: false) }
    }

    @discardableResult
    func recover(recording ledger: SyncReplayLedger? = nil) throws -> VaultChange {
        try coordinate(recording: ledger) { $0.recovered }
    }

    func coordinate(
        recording ledger: SyncReplayLedger? = nil, _ action: (VaultOperationHistory) throws -> VaultChange
    ) throws -> VaultChange {
        workspaceMutationLock.lock()
        defer { workspaceMutationLock.unlock() }
        let store = try managedWorkspaceText(root.absoluteString, home: home)
        try requireWorkspaceMutationRoot(store.root)
        let recovered = try store.recover()
        let directory = try VaultOperationHistory.location(root: root, home: home)
        let settings = VaultListStore(home: home, root: root)
        let history = try VaultOperationHistory(store: store, directory: directory, settings: settings,
                                                recording: ledger, afterStep: afterStep)
        // A retry can itself complete the interrupted action. Report that change
        // before consuming another stack entry or validating a pre-crash snapshot.
        var change = try history.replayedPendingAction ? history.recovered : action(history)
        change.recoveredStorage = recovered
        change.resumedAction = history.replayedPendingAction
        return change
    }
}
