import Foundation
import Observation

/// Keep submitted and waiting edits visible until their own persistence
/// attempt ends. The authoritative library remains the sole source for writes.
@MainActor @Observable
final class ListWriteQueue {
    private struct Submission {
        let id = UUID()
        var write: ListWrite
        let retrying: Bool

        @MainActor func batch(in library: Library?) -> ListReadBatch? {
            guard !retrying, write.accepted == nil else { return nil }
            return ListReadBatch(write.edit, indexed: library)
        }

        @MainActor var allowsBatch: Bool {
            guard !retrying, write.accepted == nil else { return false }
            switch write.edit {
            case .flag(let flag): return flag.isIndependent || flag.key == "_favorite"
            case .reorder: return true
            default: return false
            }
        }

        @MainActor func preview(in model: Workspace) -> ListEdit? {
            guard write.accepted == nil else { return nil }
            if let preview = write.preview, preview.target.current(in: model.active?.id, library: model.library) {
                return preview
            }
            return write.edit
        }

        mutating func advance(after prior: ListEdit, receipt: VaultChange, library: Library) {
            guard !retrying, let next = write.edit.following(prior, receipt: receipt, library: library) else { return }
            write.edit = next
            write.preview = nil
        }
    }

    private struct Version: Equatable {
        let queue: UUID
        let library: UUID
        let vault: String?
    }

    @ObservationIgnored private let reads = FlagReads { try await ListWriteQueue.prepare($0, disk: $1) }
    @ObservationIgnored private var preparing: (disk: VaultDisk, library: Library?)?
    @ObservationIgnored private var unverifiedOrder = Set<UUID?>()
    private var needsFavoriteRefresh: Bool { !unverifiedOrder.isEmpty }
    private var revision = UUID()
    @ObservationIgnored private var cached: (Version, ListProjection)?
    private var waiting: [Submission] = [] { didSet { revision = UUID() } }
    private var running: Submission? { didSet { revision = UUID() } }
    var isEmpty: Bool { waiting.isEmpty && running == nil }

    var canAddBatch: Bool {
        running?.allowsBatch == true && waiting.allSatisfy(\.allowsBatch)
    }

    func projection(in workspace: Workspace) -> ListProjection {
        let version = Version(queue: revision, library: workspace.libraryRevision, vault: workspace.active?.id)
        if let cached, cached.0 == version { return cached.1 }
        var edits: [ListEdit] = []
        if let current = running?.preview(in: workspace) { edits.append(current) }
        edits += waiting.compactMap { $0.preview(in: workspace) }
        let result = ListProjection(edits, vault: version.vault, library: workspace.library)
        cached = (version, result)
        return result
    }

    func advance(after prior: ListEdit, in model: Workspace) {
        guard let receipt = model.lastOperation else { return }
        for index in waiting.indices {
            waiting[index].advance(after: prior, receipt: receipt, library: model.library)
        }
    }

    func submit(_ write: ListWrite, retrying: Bool, in model: Workspace) {
        let item = Submission(write: write, retrying: retrying)
        if retrying {
            waiting.insert(item, at: 0)
        } else {
            waiting.append(item)
            startReads()
        }
        guard !model.busy, model.failedWrite == nil else { return }
        drain(in: model)
    }

    func resume(in model: Workspace) {
        running = nil
        // A retry must settle before a later tap can inspect its result.
        if model.failedWrite == nil { drain(in: model) } else { reads.clear() }
    }

    func discardFlags(dependingOn prior: FlagEdit) {
        waiting.removeAll { item in
            guard case .flag(let flag) = item.write.edit else { return false }
            return flag.vault == prior.vault && flag.note.path == prior.note.path
        }
    }

    // A durable change may have succeeded even when its readback failed.
    // Never allocate another index from an unverified list of favorites.
    func invalidateFavoriteOrder(after change: VaultChange) {
        unverifiedOrder.insert(change.completedSubmission)
        reads.clear()
    }

    func verified(_ change: VaultChange) {
        if let record = change.completedSubmission { unverifiedOrder.remove(record) }
    }

    func reindexed() {
        unverifiedOrder.removeAll()
    }

    func restoreOrder(for write: ListWrite, in model: Workspace) async throws {
        guard needsFavoriteRefresh, write.accepted == nil else { return }
        switch write.edit {
        case .flag(let flag) where flag.key == "_favorite" && flag.enabled: try await model.reload()
        case .reorder: try await model.reload()
        default: break
        }
    }

    func clear() {
        reads.clear()
        waiting.removeAll()
        running = nil
    }

    // Preparation starts after editor flush and recovery. No provider read
    // holds the mutation lock. Shared actions retain their submission order.
    func nextPreparedEdit(
        on disk: VaultDisk?, indexed library: Library
    ) async throws -> (write: ListWrite, sample: FlagReads.Ready)? {
        let available = needsFavoriteRefresh ? nil : library
        guard let first = running, first.batch(in: available) != nil, let disk else { return nil }
        preparing = (disk, available)
        defer { preparing = nil }
        startReads()
        let sample = try await reads.next()
        if sample.id == first.id { return (first.write, sample) }
        guard let index = waiting.firstIndex(where: { $0.id == sample.id }) else { throw CancellationError() }
        let selected = waiting.remove(at: index)
        waiting.insert(first, at: 0)
        running = selected
        return (selected.write, sample)
    }

    private func startReads() {
        guard let (disk, library) = preparing, let first = running else { return }
        let vault = first.write.edit.target.vault
        var jobs: [(UUID, ListReadBatch)] = []
        for item in [first] + waiting {
            guard item.write.edit.target.vault == vault, let batch = item.batch(in: library) else { break }
            jobs.append((item.id, batch))
        }
        reads.start(jobs, on: disk)
    }

    private static func prepare(_ flag: FlagEdit, disk: VaultDisk) async throws -> PreparedFlag {
        #if DEBUG && targetEnvironment(simulator)
        if ProcessInfo.processInfo.environment["TOLARIA_DELAYED_FLAG_FAILURE_PATH"] == flag.note.path {
            try await Task.sleep(for: .seconds(10))
            throw CocoaError(.fileReadUnknown)
        }
        #endif
        return try await PreparedFlag(flag, on: disk)
    }

    private func drain(in model: Workspace) {
        while !waiting.isEmpty {
            let item = waiting.removeFirst()
            guard item.write.edit.target.vault == model.active?.id else { continue }
            running = item
            model.perform {
                try await model.apply(item.write, retrying: item.retrying)
            }
            if model.busy { return }
            // Composition could not be committed, so no task owns this intent.
            running = nil
        }
    }
}

extension Workspace {
    var canOrganizeSelection: Bool { !busy || listRequests.writes.canAddBatch }
    var pendingRows: ListProjection { listRequests.writes.projection(in: self) }
    var listRows: [Note] { pendingRows.visible(rows, in: scope, archived: showArchived) }
    var favoriteRows: [Note] { pendingRows.favorites(in: library) }
}
