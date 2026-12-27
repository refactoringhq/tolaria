import Foundation

/// Capture only paths while the shared recovery code still holds the journal.
/// The caller holds workspaceMutationLock through validation and publication.
struct SyncReplay {
    private struct Entry: Decodable {
        let change: WorkspaceEntryChange
    }

    struct Delivery: Sendable {
        static let empty = Delivery(paths: [], receipt: nil)
        let paths: Set<String>
        let receipt: SyncReplayLedger.Receipt?
    }

    private var deliveries = [String: Delivery]()

    mutating func capture(
        _ store: WorkspaceTextRecovery, ledger: SyncReplayLedger? = nil, recover: () throws -> Bool
    ) throws {
        let pending = try Self.pendingPaths(store)
        // A blocked draft has not changed the external note. Keep the existing
        // ledger intact until the owner chooses how to recover the draft.
        if !pending.isEmpty, let ledger,
           (try? StartupDraftConflict.read(vault: ledger.vault, home: ledger.home)) != nil {
            throw WorkspaceFileError.externalChange
        }
        let receipt = try ledger?.prepare(pending)
        let recovered = try recover()
        guard recovered || pending.isEmpty else { return }
        if let receipt {
            deliveries[store.root.path] = Delivery(paths: receipt.paths, receipt: receipt)
        } else if recovered, !pending.isEmpty {
            let paths = pending.union(deliveries[store.root.path]?.paths ?? [])
            deliveries[store.root.path] = Delivery(paths: paths, receipt: nil)
        }
    }

    mutating func consume(_ root: URL) -> Delivery {
        deliveries.removeValue(forKey: root.path) ?? .empty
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
