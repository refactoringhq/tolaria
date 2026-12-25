import Foundation

struct VaultRevision: Codable {
    let oldPath: String
    let path: String
    let before: Data
    let after: Data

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
}

struct VaultOperationPlan: Codable {
    var transfers: [VaultTransfer] = []
    var edits: [VaultRevision] = []
    var moved: [String: String] = [:]
    var deleted: Set<String> = []
    var created: Set<String> = []

    var changedPaths: Set<String> {
        Set(moved.keys).union(moved.values).union(deleted).union(created).union(edits.map(\.path))
    }

    var empty: Bool { transfers.isEmpty && edits.isEmpty }

    init() {}

    init(action: VaultOperation, catalog: VaultOperationCatalog, record: URL) throws {
        switch action {
        case .createFolder(let path):
            _ = try catalog.destination(path)
            let id = UUID()
            let folder = try workspaceFileURL(root: record, path: id.uuidString)
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
            transfers = [try VaultTransfer(from: .archive(id), to: .file(path), observing: folder)]
            created.insert(path)
        case .move(let source, let destination):
            try move(source, to: destination, catalog: catalog)
        case .delete(let path):
            try remove(path, catalog: catalog)
        case .revise(let path, let before, let after):
            guard let note = catalog.note(path), note.source.utf8.elementsEqual(before.utf8) else {
                throw WorkspaceFileError.externalChange
            }
            if !before.utf8.elementsEqual(after.utf8) {
                edits = [VaultRevision(note: note, content: after, path: path)]
            }
        case .bulk(let paths, let action):
            try bulk(paths, action: action, catalog: catalog)
        }
    }

    private mutating func move(_ source: String, to destination: String, catalog: VaultOperationCatalog) throws {
        let file = try catalog.existing(source)
        if source.utf8.elementsEqual(destination.utf8) { return }
        guard !destination.lowercased().hasPrefix(source.lowercased() + "/") else {
            throw WorkspaceFileError.invalidPath
        }
        _ = try catalog.destination(destination)
        transfers = [try VaultTransfer(from: .file(source), to: .file(destination), observing: file)]
        for path in catalog.subtree(source) {
            moved[path] = destination + path.dropFirst(source.count)
        }
        edits = VaultLinkRewrite(catalog: catalog, moved: moved).edits()
    }

    private mutating func remove(_ path: String, catalog: VaultOperationCatalog) throws {
        let file = try catalog.existing(path)
        transfers.append(try VaultTransfer(from: .file(path), to: .archive(UUID()), observing: file))
        deleted.formUnion(catalog.subtree(path))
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
