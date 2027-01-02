import Darwin
import Foundation

/// Only reviewed vault-wide replacement uses these slots. The operation
/// record lives outside the vault, so Git and Files never see staged text.
struct ReplacementSlots: Codable {
    struct Entry: Codable {
        let id: UUID
        var original: LocalVersionIdentity
        var revised: LocalVersionIdentity
        private var originalAnchor: LocalVersionIdentity?
        private var revisedAnchor: LocalVersionIdentity?

        func live(undo: Bool) -> (anchor: LocalVersionIdentity, current: LocalVersionIdentity) {
            undo ? (originalAnchor ?? original, original) : (revisedAnchor ?? revised, revised)
        }

        /// The bound identity can move with each coordinated save. A later Undo
        /// still publishes continuity under the identity from the first edit.
        mutating func bind(
            _ evidence: LocalUndoContinuity, undo: Bool, path: String, witness: ReplacementContinuity.Evidence?
        ) {
            let side = undo ? \Entry.revised : \Entry.original
            let anchor = undo ? \Entry.revisedAnchor : \Entry.originalAnchor
            let current = self[keyPath: side]
            let initial = self[keyPath: anchor] ?? current
            let bound = evidence.current(initial, at: path)
            let next = current == initial ? current : evidence.current(current, at: path)
            if bound != initial {
                self[keyPath: anchor] = initial
                self[keyPath: side] = bound
            } else if next != current {
                self[keyPath: anchor] = current
                self[keyPath: side] = next
            } else if let recovered = witness?.current(initial, at: path) {
                // Consult the durable witness only when neither cached link remains.
                self[keyPath: anchor] = initial
                self[keyPath: side] = recovered
            }
        }
    }

    let directory: WorkspaceDirectoryIdentity
    var entries: [Entry]
    var retirement: ReplacementRetirement?

    init(_ edits: [VaultRevision], root: URL, record: URL) throws {
        guard (1...100).contains(edits.count), !record.path.hasPrefix(root.path + "/") else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
        directory = try WorkspaceDirectoryIdentity(record)
        try Data().write(to: Self.marker(in: record), options: .withoutOverwriting)
        try validateTextBatchPaths(edits.map(\.path))
        try Self.requireExchange(in: record)
        var names = DirectoryNames()
        entries = try edits.map { edit in
            try Task.checkCancellation()
            try names.requireSpelling(of: edit.path, in: root)
            try ListNoteReadback.requireIndexed(edit.path, in: root)
            return try Entry(edit, root: root, record: record)
        }
    }

    static func marker(in record: URL) throws -> URL {
        try workspaceFileURL(root: record, path: "replacement.marker")
    }

    /// Reject volumes without atomic exchange before publishing the intent.
    private static func requireExchange(in record: URL) throws {
        let first = try workspaceFileURL(root: record, path: UUID().uuidString)
        let second = try workspaceFileURL(root: record, path: UUID().uuidString)
        try Data().write(to: first, options: .withoutOverwriting)
        defer { _ = unlink(first.path) }
        try Data().write(to: second, options: .withoutOverwriting)
        defer { _ = unlink(second.path) }
        try exchange(first, second)
    }

    static func exchange(_ file: URL, _ slot: URL) throws {
        if renamex_np(file.path, slot.path, UInt32(RENAME_SWAP)) != 0 {
            throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno))
        }
    }
}

private extension ReplacementSlots.Entry {
    init(_ edit: VaultRevision, root: URL, record: URL) throws {
        id = UUID()
        let file = try workspaceFileURL(root: root, path: edit.path)
        let slot = try workspaceFileURL(root: record, path: id.uuidString)
        guard edit.oldPath.utf8.elementsEqual(edit.path.utf8), let before = LocalVersionIdentity(file),
              try LocalVersionFile.read(file, limit: edit.before.count) == edit.before else {
            throw WorkspaceFileError.externalChange
        }
        original = before
        try Self.stage(edit.after, replacing: file, identity: before, in: slot)
        try? FileManager.default.setAttributes([.creationDate: original.created], ofItemAtPath: slot.path)
        guard let after = LocalVersionIdentity(slot), after.device == before.device,
              before.number != after.number else { throw WorkspaceFileError.externalChange }
        revised = after
    }

    /// Copy the source's access controls and metadata, then write only via
    /// the descriptor of the private, unlinked-to-anything-else clone.
    static func stage(_ bytes: Data, replacing file: URL, identity: LocalVersionIdentity, in slot: URL) throws {
        try FileManager.default.copyItem(at: file, to: slot)
        guard let clone = LocalVersionIdentity(slot), clone.device == identity.device,
              clone.number != identity.number, identity.matchesTransfer(at: file) else {
            throw WorkspaceFileError.externalChange
        }
        let flags = O_WRONLY | O_CLOEXEC
        #if canImport(Darwin)
        let descriptor = open(replacementDescriptorPath(slot), flags | O_NOFOLLOW_ANY)
        #else
        let descriptor = open(slot.path, flags | O_NOFOLLOW)
        #endif
        guard descriptor >= 0 else { throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno)) }
        let handle = FileHandle(fileDescriptor: descriptor, closeOnDealloc: true)
        defer { try? handle.close() }
        var info = stat()
        guard fstat(descriptor, &info) == 0, info.st_nlink == 1, info.st_mode & S_IFMT == S_IFREG,
              UInt64(info.st_ino) == clone.number, UInt64(truncatingIfNeeded: info.st_dev) == clone.device else {
            throw WorkspaceFileError.externalChange
        }
        try handle.truncate(atOffset: 0)
        try handle.write(contentsOf: bytes)
        try handle.synchronize()
    }
}

extension VaultOperationPlan {
    /// Only a live file can have changed through a subsequent observed Undo.
    /// Bind it before publishing so replay never needs the bounded continuity cache.
    func boundReplacement(
        undo: Bool, continuity: LocalUndoContinuity?, witness: ReplacementContinuity.Evidence? = nil
    ) throws -> Self {
        guard var slots = replacement, let continuity else { return self }
        guard slots.entries.count == edits.count else { throw WorkspaceTextRecoveryError.invalidRecord }
        var copy = self
        for index in edits.indices {
            slots.entries[index].bind(continuity, undo: undo, path: edits[index].path, witness: witness)
        }
        copy.replacement = slots
        return copy
    }

    mutating func stageReplacement(in root: URL, record: URL) throws {
        guard let relocationRoot else { throw WorkspaceTextRecoveryError.invalidRecord }
        try relocationRoot.requireMatch(root)
        replacement = try ReplacementSlots(edits, root: root, record: record)
    }
}

/// Foundation may return /var on Apple systems. Expand just that verified
/// system link so O_NOFOLLOW_ANY still checks every container component.
func replacementDescriptorPath(_ file: URL) -> String {
    let path = file.path
    #if canImport(Darwin)
    guard path.hasPrefix("/var/"),
          let target = try? FileManager.default.destinationOfSymbolicLink(atPath: "/var"),
          target == "private/var" || target == "/private/var" else { return path }
    return "/private" + path
    #else
    return path
    #endif
}
