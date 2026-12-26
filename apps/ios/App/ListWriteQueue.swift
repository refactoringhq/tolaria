import Foundation
import Observation

/// Keep submitted and waiting edits visible until their own persistence
/// attempt ends. The authoritative library remains the sole source for writes.
@MainActor @Observable
final class ListWriteQueue {
    private struct Submission {
        var write: ListWrite
        let retrying: Bool

        @MainActor func preview(in model: Workspace) -> ListEdit? {
            guard write.accepted == nil else { return nil }
            if let preview = write.preview, preview.target.current(in: model.active?.id, library: model.library) {
                return preview
            }
            return write.edit
        }

        mutating func advance(after prior: FlagEdit, receipt: VaultChange, library: Library) {
            guard !retrying, case .flag(let flag) = write.edit,
                  let next = flag.following(prior, receipt: receipt, library: library) else { return }
            write.edit = .flag(next)
            write.preview = nil
        }
    }

    private struct Version: Equatable {
        let queue: UUID
        let library: UUID
        let vault: String?
    }

    private var revision = UUID()
    @ObservationIgnored private var cached: (Version, ListProjection)?
    private var waiting: [Submission] = [] { didSet { revision = UUID() } }
    private var running: Submission? { didSet { revision = UUID() } }
    var isEmpty: Bool { waiting.isEmpty && running == nil }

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

    func advance(after prior: FlagEdit, in model: Workspace) {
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
        }
        guard !model.busy, model.failedWrite == nil else { return }
        drain(in: model)
    }

    func resume(in model: Workspace) {
        running = nil
        // A retry must settle before a later tap can inspect its result.
        if model.failedWrite == nil { drain(in: model) }
    }

    func discardFlags(dependingOn prior: FlagEdit) {
        waiting.removeAll { item in
            guard case .flag(let flag) = item.write.edit else { return false }
            return flag.vault == prior.vault && flag.note.path == prior.note.path
        }
    }

    func clear() {
        waiting.removeAll()
        running = nil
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
    var pendingRows: ListProjection { listRequests.writes.projection(in: self) }
    var listRows: [Note] { pendingRows.visible(rows, in: scope, archived: showArchived) }
    var favoriteRows: [Note] { pendingRows.favorites(in: library) }
}
