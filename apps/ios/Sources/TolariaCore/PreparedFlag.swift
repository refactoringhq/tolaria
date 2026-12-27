import Foundation

/// Organize, archive and restore affect only the submitted notes. Favorites need
/// the full catalog to maintain their order. A sample is never authority to write.
/// The history executor compares the bytes again before publishing the intent.
struct PreparedFlag: Sendable {
    private let root: URL
    private let revisions: [VaultRevision]

    init(_ flag: FlagEdit, on disk: VaultDisk) async throws {
        let path = flag.note.path
        guard flag.isIndependent else { throw WorkspaceFileError.invalidPath }
        _ = try await ListNoteReadback(flag.note).readback(on: disk)
        let content = try flag.note.setting(flag.key, to: String(flag.enabled))
        root = disk.root.standardizedFileURL
        revisions = [VaultRevision(note: flag.note, content: content, path: path)]
    }

    init(_ batch: FlagBatch, on disk: VaultDisk, read: @escaping FlagReads.Read = {
        try await PreparedFlag($0, on: $1)
    }) async throws {
        guard Set(batch.paths).count == batch.paths.count else { throw WorkspaceFileError.invalidPath }
        let samples = try await readListNotes(batch.flags) { try await read($0, disk) }
        let directory = disk.root.standardizedFileURL
        guard samples.allSatisfy({ $0.root == directory }) else { throw WorkspaceFileError.externalChange }
        root = directory
        revisions = samples.flatMap(\.revisions)
    }

    func plan(in directory: URL) throws -> VaultOperationPlan {
        guard root == directory.standardizedFileURL else { throw WorkspaceFileError.externalChange }
        var result = VaultOperationPlan()
        result.localFlag = true
        result.edits = try revisions.filter { try needsWrite($0, in: directory) }
        return result
    }

    private func needsWrite(_ revision: VaultRevision, in directory: URL) throws -> Bool {
        try ListNoteReadback.requireIndexed(revision.path, in: directory)
        guard revision.before == revision.after else { return true }
        // Unchanged members are absent from the journal's normal preflight.
        let file = try workspaceFileURL(root: directory, path: revision.path)
        guard try Data(contentsOf: file) == revision.before else { throw WorkspaceFileError.externalChange }
        return false
    }
}

struct ListNoteReadback: Sendable {
    private let path: String
    private let expected: Data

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

extension FlagEdit {
    var isIndependent: Bool { key == "_organized" || key == "_archived" }
}
