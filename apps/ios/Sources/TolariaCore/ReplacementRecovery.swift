import Foundation

/// A file handle can outlive a rename. Keep an unexpected write and the
/// reviewed preimage outside the vault, even after its Undo record expires.
struct ReplacementRecovery {
    let directory: URL
    let vault: WorkspaceDirectoryIdentity
    let edits: [VaultRevision]
    let slots: ReplacementSlots
    let stranded: Set<UUID>
    var entries: [ReplacementSlots.Entry] { slots.entries }

    init?(record: URL) throws {
        let file = try workspaceFileURL(root: record, path: "plan.json")
        guard let data = try LocalVersionFile.read(file, limit: 16 * 1024 * 1024) else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
        let plan = try JSONDecoder().decode(VaultOperationPlan.self, from: data)
        guard let slots = plan.replacement else { return nil }
        guard let root = plan.relocationRoot, slots.entries.count == plan.edits.count else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
        try slots.directory.requireMatch(record)
        let marker = try ReplacementSlots.marker(in: record)
        guard let data = try LocalVersionFile.read(marker, limit: 8192) else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
        stranded = data.isEmpty ? [] : try JSONDecoder().decode(Set<UUID>.self, from: data)
        directory = record
        vault = root
        self.slots = slots
        edits = plan.edits
    }

    enum Content {
        case original
        case revised
        case displaced(LocalVersionIdentity)
    }

    func slot(at index: Int) throws -> URL {
        try workspaceFileURL(root: directory, path: entries[index].id.uuidString)
    }

    func content(at index: Int) throws -> Content {
        let file = try slot(at: index)
        guard let identity = LocalVersionIdentity(file) else { throw WorkspaceFileError.externalChange }
        let entry = entries[index]
        let edit = edits[index]
        if try matches(entry.original, edit.before, at: file) { return .original }
        if try matches(entry.revised, edit.after, at: file) { return .revised }
        return .displaced(identity)
    }

    private func matches(_ identity: LocalVersionIdentity, _ bytes: Data, at file: URL) throws -> Bool {
        guard identity.matchesTransfer(at: file) else { return false }
        return try LocalVersionFile.read(file, limit: bytes.count) == bytes && identity.matchesTransfer(at: file)
    }
}
