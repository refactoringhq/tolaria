import Foundation

/// Never infer a continuous file identity from matching names or Markdown bytes.
struct LocalVersionIdentity: Codable, Equatable, Sendable {
    let device: UInt64
    let number: UInt64
    let created: Date
    let modified: Date

    init?(_ file: URL) {
        guard let values = try? FileManager.default.attributesOfItem(atPath: file.path),
              values[.type] as? FileAttributeType == .typeRegular, values[.referenceCount] as? Int == 1,
              let device = values[.systemNumber] as? NSNumber, let number = values[.systemFileNumber] as? NSNumber,
              number.uint64Value > 0, let created = values[.creationDate] as? Date,
              let modified = values[.modificationDate] as? Date else { return nil }
        self.device = device.uint64Value
        self.number = number.uint64Value
        self.created = created
        self.modified = modified
    }

    /// VaultFileDate may reinstate the original birth date after an atomic save.
    func matchesReplacement(_ final: Self, original: Self) -> Bool {
        device == final.device && number == final.number && modified == final.modified
            && (created == final.created || original.created == final.created)
    }
}

/// Optional local metadata beside a history plan. No note bytes or paths are stored here.
struct LocalVersionProof: Codable {
    let record: UUID
    let before: LocalVersionIdentity
    let after: LocalVersionIdentity

    static func file(_ record: UUID, in directory: URL, undoOnly: Bool = false) throws -> URL {
        let name = undoOnly ? "/undo-identity.json" : "/identity.json"
        return try workspaceFileURL(root: directory, path: record.uuidString + name)
    }

    static func forUndo(_ record: UUID, in directory: URL) throws -> URL {
        // The confirmed identity includes any restoration of the original creation date.
        let confirmed = try file(record, in: directory)
        if FileManager.default.fileExists(atPath: confirmed.path) { return confirmed }
        return try file(record, in: directory, undoOnly: true)
    }
}

final class LocalVersionCapture {
    private let file: URL?
    private let pending: (record: UUID, directory: URL)?
    private var replacement: (before: LocalVersionIdentity, after: LocalVersionIdentity)?

    init(root: URL, path: String, pending: (UUID, URL)? = nil) {
        file = try? workspaceFileURL(root: root, path: path)
        self.pending = pending
    }

    /// Both samples run inside the writer's existing coordinated replacement.
    func observe(_ destination: URL) -> (() -> Void)? {
        guard let file, file.standardizedFileURL == destination.standardizedFileURL,
              let before = LocalVersionIdentity(file) else { return nil }
        return {
            guard let after = LocalVersionIdentity(file), before.device == after.device,
                  before.number != after.number else { return }
            self.replacement = (before, after)
            // A crash after replacement can leave the text receipt and final draft proof unpublished.
            if let pending = self.pending {
                self.publish(record: pending.record, in: pending.directory, undoOnly: true)
            }
        }
    }

    func proof(record: UUID) -> LocalVersionProof? {
        guard let replacement, let file, let current = LocalVersionIdentity(file),
              replacement.after.matchesReplacement(current, original: replacement.before) else { return nil }
        return LocalVersionProof(record: record, before: replacement.before, after: current)
    }

    /// Keep a displaced write bound to the identity observed inside coordination. Neither
    /// that identity nor a non-draft operation may authorize a historical preview.
    func publish(record: UUID, in directory: URL, undoOnly: Bool = false) {
        guard let replacement else { return }
        let confirmed = proof(record: record)
        let evidence = confirmed ?? LocalVersionProof(record: record, before: replacement.before,
                                                      after: replacement.after)
        guard let destination = try? LocalVersionProof.file(record, in: directory,
                                                            undoOnly: undoOnly || confirmed == nil) else { return }
        try? JSONEncoder().encode(evidence).write(to: destination, options: .withoutOverwriting)
    }
}
