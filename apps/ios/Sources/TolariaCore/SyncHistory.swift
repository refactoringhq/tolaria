import Foundation
import Observation

/// Keep edits in memory until a trusted ledger is readable. After a successful
/// read, retries always write the latest in-memory snapshot, never reload stale data.
@Observable @MainActor
final class SyncHistory {
    private let files: MobilePreferences
    private(set) var records = [String: SyncRecord]()
    private(set) var failed = false
    private var loaded = false
    private var restoring = false
    @ObservationIgnored private var pending: Task<Void, Never>?
    @ObservationIgnored private var receipts = [String: SyncReplayLedger.Receipt]()
    @ObservationIgnored private var latest = UUID()

    init(files: MobilePreferences) {
        self.files = files
    }

    var available: Bool { loaded && !failed }

    func restore() async {
        guard !restoring else { return }
        restoring = true
        defer { restoring = false }
        if !loaded {
            do {
                let durable = try await files.readHistory()
                hydrate(durable)
            } catch {
                failed = true
                return
            }
        } else if failed {
            enqueue()
        }
        await flush()
        guard available else { return }
        do {
            for id in try await files.pendingRemovals() { try await remove(id) }
        } catch {
            failed = true
        }
    }

    private func hydrate(_ durable: [String: SyncRecord]) {
        let changes = records
        records = durable
        loaded = true
        failed = false
        for (id, early) in changes {
            records[id, default: SyncRecord()].mergeUnverified(early)
        }
        if !changes.isEmpty { enqueue() }
    }

    func patch(_ id: String, _ apply: (inout SyncRecord) -> Void) {
        apply(&records[id, default: SyncRecord()])
        if loaded { enqueue() }
    }

    func remove(_ id: String) async throws {
        guard loaded else { throw CocoaError(.fileReadUnknown) }
        records.removeValue(forKey: id)
        receipts.removeValue(forKey: id)
        enqueue()
        try await persist()
        guard records[id] == nil else { throw WorkspaceFileError.externalChange }
        try await files.acknowledgeRemoval(id)
    }

    func recovered(_ change: VaultChange, in id: String, replaying replay: SyncReplay.Delivery = .empty) async {
        let changed = change.changedPaths.union(replay.paths)
        if let receipt = replay.receipt { receipts[id] = receipt }
        guard !changed.isEmpty else { return }
        patch(id) { $0.mark(Array(changed)) }
        await flush()
    }

    private func enqueue() {
        let snapshot = records
        let captured = receipts
        let predecessor = pending
        let id = UUID()
        latest = id
        pending = Task {
            await predecessor?.value
            do {
                try await files.writeHistory(snapshot, acknowledging: captured)
                for (key, receipt) in captured where receipts[key]?.generation == receipt.generation {
                    receipts.removeValue(forKey: key)
                }
                failed = false
            } catch {
                failed = true
            }
            if latest == id { pending = nil }
        }
    }

    func flush() async {
        while let pending { await pending.value }
    }

    func persist() async throws {
        var revision: UUID
        repeat {
            await flush()
            try Task.checkCancellation()
            guard available else { throw CocoaError(.fileWriteUnknown) }
            revision = latest
            do {
                try await files.verifyHistory(records)
            } catch {
                if revision == latest {
                    failed = true
                    throw error
                }
            }
        } while revision != latest
        try Task.checkCancellation()
    }
}
