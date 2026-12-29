import Foundation

private extension URL {
    // Foundation can retain the caller's directory hint after standardization.
    // Build both identities from the validated local path with the same hint.
    var vaultDirectoryURL: URL {
        URL(fileURLWithPath: standardizedFileURL.path, isDirectory: true)
    }
}

/// The submitted notes supply the only bytes a flag can replace. Favorites also
/// need the indexed order. A sample is never authority to write.
/// The history executor compares the bytes again before publishing the intent.
struct PreparedFlag: Sendable {
    private let root: URL
    private let revisions: [VaultRevision]

    init(_ flag: FlagEdit, on disk: VaultDisk) async throws {
        let path = flag.note.path
        guard flag.isIndependent else { throw WorkspaceFileError.invalidPath }
        _ = try await ListNoteReadback(flag.note).readback(on: disk)
        let content = try flag.note.setting(flag.key, to: String(flag.enabled))
        root = disk.root.vaultDirectoryURL
        revisions = [VaultRevision(note: flag.note, content: content, path: path)]
    }

    // The queue reserves favorite order until the prior change is reflected.
    // Use the authoritative index, never the projected sidebar order.
    init(favorite flag: FlagEdit, indexed library: Library, on disk: VaultDisk) async throws {
        let note = flag.note
        guard flag.key == "_favorite", !note.invalidFrontmatter, flag.enabled != note.favorite,
              library[note.path]?.source.utf8.elementsEqual(note.source.utf8) == true else {
            throw WorkspaceFileError.externalChange
        }
        _ = try await ListNoteReadback(note).readback(on: disk)
        root = disk.root.vaultDirectoryURL
        revisions = [try FavoriteMutation.toggling(note, desired: flag.enabled, notes: library.notes)]
    }

    init(order move: FavoriteMove, on disk: VaultDisk) async throws {
        revisions = try move.revisions()
        root = disk.root.vaultDirectoryURL
        _ = try await ListNoteReadback.readAll(move.notes.map(ListNoteReadback.init), on: disk)
    }

    init(_ batch: FlagBatch, on disk: VaultDisk, read: @escaping FlagReads.Read = {
        try await PreparedFlag($0, on: $1)
    }) async throws {
        guard Set(batch.paths).count == batch.paths.count else { throw WorkspaceFileError.invalidPath }
        let samples = try await readListNotes(batch.flags) { try await read($0, disk) }
        let directory = disk.root.vaultDirectoryURL
        guard samples.allSatisfy({ $0.root == directory }) else { throw WorkspaceFileError.externalChange }
        root = directory
        revisions = samples.flatMap(\.revisions)
    }

    func plan(in directory: URL) throws -> VaultOperationPlan {
        guard root == directory.vaultDirectoryURL else { throw WorkspaceFileError.externalChange }
        var result = VaultOperationPlan()
        result.localFlag = true
        result.edits = try revisions.filter { try needsWrite($0, in: directory) }
        return result
    }

    private func needsWrite(_ revision: VaultRevision, in directory: URL) throws -> Bool {
        try ListNoteReadback.requireIndexed(revision.path, in: directory)
        // Query the stored name of each component without enumerating sibling files.
        var parent = directory
        for part in revision.path.split(separator: "/") {
            parent.appendPathComponent(String(part))
            guard try parent.resourceValues(forKeys: [.nameKey]).name == String(part) else {
                throw WorkspaceFileError.externalChange
            }
        }
        guard revision.before == revision.after else { return true }
        // Unchanged members are absent from the journal's normal preflight.
        let file = try workspaceFileURL(root: directory, path: revision.path)
        guard try Data(contentsOf: file) == revision.before else { throw WorkspaceFileError.externalChange }
        return false
    }
}

enum PreparedListEdit: Sendable {
    case flags(PreparedFlag)
    case deletion(PreparedDeletion)

    init(_ batch: ListReadBatch, on disk: VaultDisk, read: @escaping FlagReads.Read = {
        try await PreparedFlag($0, on: $1)
    }) async throws {
        switch batch {
        case .flags(let flags): self = .flags(try await PreparedFlag(flags, on: disk, read: read))
        case .favorite(let flag, let library):
            self = .flags(try await PreparedFlag(favorite: flag, indexed: library, on: disk))
        case .reorder(let move):
            self = .flags(try await PreparedFlag(order: move, on: disk))
        case .deletion(let notes): self = .deletion(try await PreparedDeletion(notes, on: disk))
        }
    }

    func plan(in directory: URL) throws -> VaultOperationPlan {
        switch self {
        case .flags(let flags): try flags.plan(in: directory)
        case .deletion(let deletion): try deletion.plan(in: directory)
        }
    }
}

struct PreparedDeletion: Sendable {
    private let root: URL
    private let notes: [Note]

    init(_ notes: [Note], on disk: VaultDisk) async throws {
        guard !notes.isEmpty, Set(notes.map { $0.path.lowercased() }).count == notes.count else {
            throw WorkspaceFileError.invalidPath
        }
        root = disk.root.vaultDirectoryURL
        self.notes = try await ListNoteReadback.readAll(notes.map(ListNoteReadback.init), on: disk)
    }

    func plan(in directory: URL) throws -> VaultOperationPlan {
        guard root == directory.vaultDirectoryURL else { throw WorkspaceFileError.externalChange }
        var result = VaultOperationPlan()
        var names = DirectoryNames()
        for note in notes {
            let path = note.path
            try ListNoteReadback.requireIndexed(path, in: directory)
            try names.requireSpelling(of: path, in: directory)
            let file = try workspaceFileURL(root: directory, path: path)
            let transfer = try VaultTransfer(from: .file(path), to: .archive(UUID()), observing: file)
            // Bind the journal's own fingerprint to the approved bytes. A
            // separate read here could observe a different file version.
            let expected = textRecoveryDigest(Data(note.source.utf8))
            guard !transfer.before.directory, transfer.before.digest == expected else {
                throw WorkspaceFileError.externalChange
            }
            result.transfers.append(transfer)
            result.deleted.insert(path)
        }
        return result
    }
}

/// Opening a URL on a case-insensitive volume can follow a renamed file
/// or parent. Check each component once per directory before archiving.
private struct DirectoryNames {
    private var entries: [URL: Set<String>] = [:]

    mutating func requireSpelling(of path: String, in directory: URL) throws {
        var parent = directory
        for part in path.split(separator: "/").map(String.init) {
            if entries[parent] == nil {
                entries[parent] = Set(try FileManager.default.contentsOfDirectory(atPath: parent.path))
            }
            guard entries[parent]?.contains(part) == true else { throw WorkspaceFileError.externalChange }
            parent.appendPathComponent(part)
        }
    }
}

struct ListNoteReadback: Sendable {
    private let path: String
    private let expected: Data

    private init(path: String) {
        self.path = path
        expected = Data()
    }

    static func existing(_ path: String, on disk: VaultDisk) async throws -> Note? {
        let root = try managedWorkspaceText(disk.root.absoluteString, home: disk.home).root
        try requireWorkspaceMutationRoot(root)
        let file = try workspaceFileURL(root: root, path: path)
        do {
            _ = try FileManager.default.attributesOfItem(atPath: file.path)
        } catch CocoaError.fileReadNoSuchFile {
            return nil
        }
        return try await Self(path: path).readback(on: disk, checkingBytes: false)
    }

    init(_ note: Note) {
        path = note.path
        expected = Data(note.source.utf8)
    }

    init(_ revision: VaultRevision, undo: Bool) {
        path = revision.path
        expected = undo ? revision.before : revision.after
    }

    static func requireIndexed(_ path: String, in root: URL) throws {
        guard path.isMarkdownPath else { throw WorkspaceFileError.invalidPath }
        let file = try workspaceFileURL(root: root, path: path)
        let values = try file.resourceValues(forKeys: [.isRegularFileKey, .isHiddenKey])
        guard values.isRegularFile == true, values.isHidden != true else { throw WorkspaceFileError.invalidPath }
        var parent = root
        for part in path.split(separator: "/").dropLast() {
            parent.appendPathComponent(String(part))
            let folder = try parent.resourceValues(forKeys: [.isHiddenKey, .isPackageKey])
            guard part != "node_modules", folder.isHidden != true, folder.isPackage != true else {
                throw WorkspaceFileError.invalidPath
            }
        }
    }

    func readback(on disk: VaultDisk, checkingBytes: Bool = true) async throws -> Note {
        let root = try managedWorkspaceText(disk.root.absoluteString, home: disk.home).root
        let request = await NoteReadRequest()
        let text = try await request.load {
            try Self.requireIndexed(path, in: root)
            return try await disk.readSelection(path)
        }
        guard !checkingBytes || text.utf8.elementsEqual(expected) else { throw WorkspaceFileError.externalChange }
        let file = try workspaceFileURL(root: root, path: path)
        let dates = try file.resourceValues(forKeys: [.contentModificationDateKey, .creationDateKey])
        return Note(path: path, source: text, modified: dates.contentModificationDate ?? .distantPast,
                    created: dates.creationDate)
    }
}

extension VaultOperationPlan {
    /// A pure note removal and its Undo or Redo affect the same paths.
    /// Folders, metadata and compound edits still require a full refresh.
    var noteRemovalPaths: Set<String> {
        guard !deleted.isEmpty, changedPaths == deleted, transfers.count == deleted.count,
              edits.isEmpty, preferences == nil else { return [] }
        for transfer in transfers {
            guard case .file(let path) = transfer.source, case .archive = transfer.destination,
                  !transfer.before.directory, path.isMarkdownPath, deleted.contains(path) else { return [] }
        }
        return deleted
    }
}

extension Library {
    /// A second writer may already have recreated a removed path. Reconcile
    /// what is there now without touching an unrelated blocked provider read.
    func refreshing(_ paths: Set<String>, on disk: VaultDisk) async throws -> Library {
        let current = try await readListNotes(paths.sorted()) { try await ListNoteReadback.existing($0, on: disk) }
        let visible = current.compactMap { $0 }
        var names = DirectoryNames()
        for note in visible { try names.requireSpelling(of: note.path, in: disk.root) }
        let unchanged = notes.filter { !paths.contains($0.path) }
        return Library(notes: unchanged + visible, files: fileSearch)
    }
}

extension FlagEdit {
    var isIndependent: Bool { key == "_organized" || key == "_archived" }
}
