import Foundation
import Observation

/// Keep deletion identities in display order. Two deleted versions can have the same path.
@MainActor @Observable
final class TrashSelection: Identifiable {
    private let items: [TrashItem]
    private(set) var chosen = Set<UUID>()
    private(set) var restored = Set<UUID>()
    private(set) var stopped: TrashItem?
    private(set) var restoring = false
    private(set) var total = 0

    init(_ items: [TrashItem]) {
        self.items = items
    }

    var remaining: [TrashItem] { items.filter { !restored.contains($0.id) } }
    var allChosen: Bool { !chosen.isEmpty && chosen.count + restored.count == items.count }
    var complete: Bool { !restoring && stopped == nil && total > 0 && restored.count == total }

    func toggle(_ item: TrashItem) {
        guard !restoring, !restored.contains(item.id), items.contains(item) else { return }
        if !chosen.insert(item.id).inserted { chosen.remove(item.id) }
    }

    func toggleAll() {
        guard !restoring else { return }
        chosen = allChosen ? [] : Set(remaining.map(\.id))
    }

    /// Keep a receipt before refreshing the workspace. A failed refresh must
    /// never offer the user a second write for an already restored note.
    func restore(
        prepare: () async throws -> Void,
        destination: (TrashItem) async throws -> String?,
        write: (TrashItem) async throws -> VaultChange,
        refresh: (VaultChange) async throws -> Void
    ) async {
        guard !restoring, !chosen.isEmpty else { return }
        let queue = remaining.filter { chosen.contains($0.id) }
        guard var current = queue.first else { return }
        restoring = true
        stopped = nil
        total = restored.count + queue.count
        defer { restoring = false }
        do {
            try await prepare()
            for item in queue {
                current = item
                try Task.checkCancellation()
                guard let path = try await destination(item), path.utf8.elementsEqual(item.path.utf8) else {
                    throw WorkspaceFileError.externalChange
                }
                try Task.checkCancellation()
                let result = try await write(item)
                if !result.resumedAction {
                    restored.insert(item.id)
                    chosen.remove(item.id)
                }
                try await refresh(result)
                if result.resumedAction { throw WorkspaceFileError.externalChange }
            }
        } catch {
            stopped = current
        }
    }
}

/// Only the visible title and excerpt are indexed. Drop this snapshot on
/// dismissal, refresh or vault change. It never feeds global search history.
struct TrashSearchIndex: Sendable {
    private var text = [TrashItem: String]()
    private(set) var partial = false

    static func read(
        _ items: [TrashItem], load: @Sendable (TrashItem) async throws -> Note
    ) async throws -> Self {
        var index = Self()
        for item in items {
            try Task.checkCancellation()
            do {
                let note = try await load(item)
                index.text[item] = note.title.folded + "\n" + note.snippet.folded
            } catch is CancellationError {
                throw CancellationError()
            } catch {
                index.partial = true
            }
        }
        try Task.checkCancellation()
        return index
    }

    func matching(_ query: String, in items: [TrashItem]) -> [TrashItem] {
        let term = query.folded
        guard !term.isEmpty else { return items }
        return items.filter { item in
            item.path.folded.contains(term) || text[item]?.contains(term) == true
        }
    }
}
