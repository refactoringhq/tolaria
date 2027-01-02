import Foundation

struct VaultRevision: Codable {
    let oldPath: String
    let path: String
    let before: Data
    let after: Data

    init(literal change: VaultRevisionRequest) {
        oldPath = change.path
        path = change.path
        before = Data(change.before.utf8)
        after = Data(change.after.utf8)
    }

    init(note: Note, content: String, path: String) {
        oldPath = note.path
        self.path = path
        before = Data(note.source.utf8)
        after = Data(content.utf8)
    }
}

enum VaultLocation: Codable {
    case file(String)
    case archive(UUID)

    func url(in store: WorkspaceTextRecovery, record: URL) throws -> URL {
        switch self {
        case .file(let path): return try workspaceFileURL(root: store.root, path: path)
        case .archive(let id): return try workspaceFileURL(root: record, path: id.uuidString)
        }
    }
}

struct VaultTransfer: Codable {
    let source: VaultLocation
    let destination: VaultLocation
    let before: WorkspaceEntryFingerprint
    var after: WorkspaceEntryFingerprint?

    init(from source: VaultLocation, to destination: VaultLocation, observing url: URL) throws {
        guard let fingerprint = try workspaceEntryFingerprint(url) else { throw WorkspaceFileError.externalChange }
        before = fingerprint
        self.source = source
        self.destination = destination
    }

    func requireUnchanged(_ preview: PreparedFile?, folder: Bool) throws {
        guard before.directory == folder else { throw WorkspaceFileError.externalChange }
        guard let preview else { return }
        guard case .file(let path) = source, let asset = AssetReference(path), !asset.metadata,
              asset.name == preview.url.lastPathComponent, try workspaceEntryFingerprint(preview.url) == before else {
            throw WorkspaceFileError.externalChange
        }
    }
}

struct VaultOperationPlan: Codable {
    var localFlag: Bool?
    var preferences: PreferenceRevision?
    var restoredCopyIdentity: LocalVersionIdentity?
    var requiresUndoProof: Bool?
    var trash: TrashDelta?
    var relocationRoot: WorkspaceDirectoryIdentity?
    var replacement: ReplacementSlots?
    var batchRoot: WorkspaceDirectoryIdentity?
    var importProof: MarkdownImportProof?
    // Only an inspector save may pair settings with a file revision.
    private(set) var propertyPath: String?
    var transfers: [VaultTransfer] = []
    var edits: [VaultRevision] = []
    var moved: [String: String] = [:]
    var deleted: Set<String> = []
    var created: Set<String> = []

    var changedPaths: Set<String> {
        Set(moved.keys).union(moved.values).union(deleted).union(created).union(edits.map(\.path))
    }

    var empty: Bool { transfers.isEmpty && edits.isEmpty && preferences == nil }

    var fileSteps: Int { transfers.count + (edits.isEmpty ? 0 : 1) }

    func validateComposition() throws {
        if restoredCopyIdentity != nil { try validateRestoredCopy() }
        guard let path = propertyPath else {
            if preferences != nil, fileSteps > 0 { throw WorkspaceTextRecoveryError.invalidRecord }
            return
        }
        guard preferences != nil, created.isEmpty, deleted.isEmpty,
              edits.contains(where: { $0.oldPath == path }) else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
    }

    init() {}

    init(action: VaultOperation, catalog: VaultOperationCatalog, record: URL) throws {
        switch action {
        case .savedView, .favorites, .editType:
            try applyMetadata(action, catalog: catalog, record: record)
        case .createFolder(let path):
            _ = try catalog.destination(path, folder: true)
            let id = UUID()
            let folder = try workspaceFileURL(root: record, path: id.uuidString)
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
            transfers = [try VaultTransfer(from: .archive(id), to: .file(path), observing: folder)]
            created.insert(path)
        case .move(let source, let destination, let preview):
            try move(source, to: destination, catalog: catalog, preview: preview)
        case .moveNotes(let paths, let folder):
            try moveNotes(paths, to: folder, catalog: catalog)
        case .delete(let path, let preview, let expected):
            try remove(path, catalog: catalog, preview: preview, expected: expected)
        case .revision(let request):
            try revise(request, catalog: catalog, record: record)
        case .bulk(let paths, let action):
            try bulk(paths, action: action, catalog: catalog)
        }
    }

    private mutating func applyMetadata(
        _ action: VaultOperation, catalog: VaultOperationCatalog, record: URL
    ) throws {
        switch action {
        case .savedView(let change): try applyViews(change, catalog: catalog, record: record)
        case .favorites(let change): edits = try change.revisions(catalog)
        case .editType(let change): try applyType(change, catalog: catalog, record: record)
        default: throw WorkspaceFileError.invalidPath
        }
    }

    private mutating func revise(
        _ request: VaultRevisionRequest, catalog: VaultOperationCatalog, record: URL
    ) throws {
        if request.literal {
            try reviseLiteral(request, catalog: catalog)
            return
        }
        guard let note = catalog.note(request.path), note.source.utf8.elementsEqual(request.before.utf8) else {
            throw WorkspaceFileError.externalChange
        }
        preferences = request.displayChange
        let changed = !request.before.utf8.elementsEqual(request.after.utf8)
        if changed, preferences != nil { propertyPath = note.path }
        if let title = request.title, changed {
            let filename = NoteFilename(request.path, occupied: Array(catalog.paths))
            if let destination = filename.fromTitle(title).destination {
                try retitle(note, content: request.after, to: destination, catalog: catalog)
                return
            }
        }
        if changed {
            edits = [VaultRevision(note: note, content: request.after, path: request.path)]
        }
        if let target = request.creation { try stageCreation(target, catalog: catalog, record: record) }
    }

    private mutating func reviseLiteral(_ request: VaultRevisionRequest, catalog: VaultOperationCatalog) throws {
        guard catalog.files[request.path] != nil, let file = AssetReference(request.path),
              file.kind == .text, !file.metadata, !request.after.utf8.contains(0) else {
            throw WorkspaceFileError.invalidPath
        }
        let edit = VaultRevision(literal: request)
        guard try Data(contentsOf: catalog.existing(request.path)) == edit.before else {
            throw WorkspaceFileError.externalChange
        }
        if edit.before != edit.after { edits.append(edit) }
    }

    private mutating func retitle(
        _ note: Note, content: String, to destination: String, catalog: VaultOperationCatalog
    ) throws {
        try move(note.path, to: destination, catalog: catalog)
        let revised = Note(path: note.path, source: content, modified: note.modified)
        let rewritten = try VaultLinkRewrite(catalog: catalog, moved: moved).replacingLinks(in: revised)
        guard !Note(path: destination, source: rewritten, modified: note.modified).invalidFrontmatter else {
            throw NotePropertyError.invalidHeader
        }
        edits.removeAll { $0.oldPath == note.path }
        edits.append(VaultRevision(note: note, content: rewritten, path: destination))
    }

    private mutating func move(
        _ source: String, to destination: String, catalog: VaultOperationCatalog, preview: PreparedFile? = nil
    ) throws {
        let file = try catalog.existing(source)
        relocationRoot = try WorkspaceDirectoryIdentity(catalog.root)
        if source.utf8.elementsEqual(destination.utf8) { return }
        guard !destination.lowercased().hasPrefix(source.lowercased() + "/") else {
            throw WorkspaceFileError.invalidPath
        }
        if preview != nil, AssetReference(destination)?.metadata != false { throw WorkspaceFileError.invalidPath }
        let folder = catalog.folders.contains(source)
        _ = try catalog.destination(destination, folder: folder)
        let scope = try catalog.checkedSubtree(source)
        let transfer = try VaultTransfer(from: .file(source), to: .file(destination), observing: file)
        try transfer.requireUnchanged(preview, folder: folder)
        transfers = [transfer]
        for path in scope {
            moved[path] = destination + path.dropFirst(source.count)
        }
        edits = try VaultLinkRewrite(catalog: catalog, moved: moved).edits()
    }

    private mutating func remove(
        _ path: String, catalog: VaultOperationCatalog, preview: PreparedFile? = nil, expected: Data? = nil
    ) throws {
        let file = try catalog.existing(path)
        let scope = try catalog.checkedSubtree(path)
        let transfer = try VaultTransfer(from: .file(path), to: .archive(UUID()), observing: file)
        try transfer.requireUnchanged(preview, folder: catalog.folders.contains(path))
        if let expected {
            guard let entry = catalog.files[path], entry.path.utf8.elementsEqual(path.utf8),
                  entry.source?.utf8.elementsEqual(expected) == true, !transfer.before.directory,
                  transfer.before.digest == textRecoveryDigest(expected) else {
                throw WorkspaceFileError.externalChange
            }
        }
        transfers.append(transfer)
        deleted.formUnion(scope)
    }

    private mutating func bulk(_ paths: [String], action: VaultBulkAction, catalog: VaultOperationCatalog) throws {
        var seen = Set<String>()
        for path in paths where seen.insert(path).inserted {
            guard catalog.files[path] != nil else { throw WorkspaceFileError.invalidPath }
            if action == .delete {
                try remove(path, catalog: catalog)
                continue
            }
            guard let note = catalog.note(path) else { throw WorkspaceFileError.invalidPath }
            let key = action == .organize ? "_organized" : "_archived"
            let content = try note.setting(key, to: String(action != .restore))
            if !content.utf8.elementsEqual(note.source.utf8) {
                edits.append(VaultRevision(note: note, content: content, path: path))
            }
        }
    }
}
