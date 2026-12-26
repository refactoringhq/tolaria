import Foundation

/// Capture only paths while the shared recovery code still holds the journal.
/// The caller holds workspaceMutationLock through validation and publication.
struct SyncReplay {
    private struct Entry: Decodable {
        let change: WorkspaceEntryChange
    }

    private var paths = [String: Set<String>]()

    mutating func capture(_ store: WorkspaceTextRecovery, recover: () throws -> Bool) throws {
        let pending = try Self.pendingPaths(store)
        guard try recover(), !pending.isEmpty else { return }
        paths[store.root.path, default: []].formUnion(pending)
    }

    mutating func consume(_ root: URL) -> Set<String> {
        paths.removeValue(forKey: root.path) ?? []
    }

    private static func pendingPaths(_ store: WorkspaceTextRecovery) throws -> Set<String> {
        var pending = Set<String>()
        if let data = try journal(store.journal) {
            let record = try WorkspaceTextRecord.read(data)
            pending.formUnion(record.entries.map(\.path))
        }
        if let data = try journal(store.entryRecovery.journal) {
            let change = try JSONDecoder().decode(Entry.self, from: data).change
            pending.insert(change.path)
            if let destination = change.toPath { pending.insert(destination) }
        }
        return pending
    }

    private static func journal(_ file: URL) throws -> Data? {
        do {
            return try Data(contentsOf: file)
        } catch CocoaError.fileReadNoSuchFile {
            return nil
        }
    }
}
