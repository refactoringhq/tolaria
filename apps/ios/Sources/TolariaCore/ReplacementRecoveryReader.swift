import Foundation

struct RecoveredReplacement: Identifiable, Sendable {
    let record: UUID
    let slot: UUID
    let identity: LocalVersionIdentity?
    let path: String
    let modified: Date

    var displaced: Bool { identity != nil }
    var id: String { slot.uuidString + (displaced ? "-file" : "-prior") }
}

extension VaultOperations {
    /// Discover copies only on request, off the main thread. A detached record
    /// can still hold a verified original that rollback couldn't put back.
    func recoveredReplacements() throws -> [RecoveredReplacement] {
        let directory = try VaultOperationHistory.location(root: root, home: home)
        guard FileManager.default.fileExists(atPath: directory.path) else { return [] }
        let history = try VaultHistoryState.read(from: workspaceFileURL(root: directory, path: "history.json"))
        let vault = try WorkspaceDirectoryIdentity(root)
        let live = Set(history.undo + history.redo)
        let names = try FileManager.default.contentsOfDirectory(atPath: directory.path)
        var items: [RecoveredReplacement] = []
        for name in names {
            try Task.checkCancellation()
            guard let id = UUID(uuidString: name), id != history.pending?.record else { continue }
            let record = try workspaceFileURL(root: directory, path: name)
            // The marker is created before the plan. No exchange can precede
            // that plan, so a staging crash here has no recoverable file.
            let plan = try workspaceFileURL(root: record, path: "plan.json")
            guard FileManager.default.fileExists(atPath: plan.path),
                  FileManager.default.fileExists(atPath: try ReplacementSlots.marker(in: record).path),
                  let archive = try ReplacementRecovery(record: record), archive.vault == vault else { continue }
            items += try archive.copies(record: id, detached: !live.contains(id))
        }
        try vault.requireMatch(root)
        return items.sorted { $0.modified > $1.modified }
    }

    /// Keep stale selections, changed roots, linked files and undecodable text
    /// out of the system sharing sheet. Nothing is written back to the vault.
    func readReplacement(_ item: RecoveredReplacement) throws -> String {
        try Task.checkCancellation()
        let directory = try VaultOperationHistory.location(root: root, home: home)
        let record = try workspaceFileURL(root: directory, path: item.record.uuidString)
        guard let archive = try ReplacementRecovery(record: record) else { throw WorkspaceFileError.externalChange }
        try archive.vault.requireMatch(root)
        let data = try archive.bytes(for: item)
        guard let source = workspaceUTF8(data) else { throw CocoaError(.fileReadInapplicableStringEncoding) }
        return source
    }
}

extension ReplacementRecovery {
    func validatedFile(for item: RecoveredReplacement) throws -> URL {
        guard let expected = item.identity else { throw WorkspaceFileError.externalChange }
        let file = try slot(at: index(of: item))
        guard LocalVersionIdentity(file) == expected else { throw WorkspaceFileError.externalChange }
        return file
    }

    private func index(of item: RecoveredReplacement) throws -> Int {
        guard let index = entries.firstIndex(where: { $0.id == item.slot }),
              edits[index].path.utf8.elementsEqual(item.path.utf8) else { throw WorkspaceFileError.externalChange }
        return index
    }
}

private extension ReplacementRecovery {
    func copies(record: UUID, detached: Bool) throws -> [RecoveredReplacement] {
        var items: [RecoveredReplacement] = []
        for index in entries.indices {
            let entry = entries[index]
            let path = edits[index].path
            switch try content(at: index) {
            case .displaced(let identity):
                items.append(.init(record: record, slot: entry.id, identity: identity,
                                   path: path, modified: identity.modified))
            case .original where stranded.contains(entry.id): break
            case .original where detached && slots.retirement?.aborted == true: break
            case .revised where stranded.contains(entry.id):
                items.append(.init(record: record, slot: entry.id, identity: entry.revised,
                                   path: path, modified: entry.revised.modified))
                continue
            default: continue
            }
            items.append(.init(record: record, slot: entry.id, identity: nil,
                               path: path, modified: entry.original.modified))
        }
        return items
    }

    func bytes(for item: RecoveredReplacement) throws -> Data {
        guard let expected = item.identity else { return try edits[index(of: item)].before }
        let file = try validatedFile(for: item)
        guard let bytes = try LocalVersionFile.read(file, limit: 8 * 1024 * 1024),
              LocalVersionIdentity(file) == expected else { throw WorkspaceFileError.externalChange }
        return bytes
    }
}
