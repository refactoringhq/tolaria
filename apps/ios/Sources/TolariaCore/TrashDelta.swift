import Foundation

struct TrashItem: Identifiable, Hashable, Codable, Sendable {
    var id = UUID()
    let vault: WorkspaceDirectoryIdentity
    let record: UUID
    let archive: UUID
    let path: String
    let digest: String
    var child: String?
    var removed = Date()
}

enum TrashDelta: Codable {
    case remove([TrashItem])
    case restore(TrashItem)
    case retainedFolder(WorkspaceDirectoryIdentity)
}

/// Only identifiers go in the frequently rewritten history index. The Markdown stays in its
/// original operation archive. Even after 100 other edits a visible item still owns that record.
struct TrashIndex: Codable, Equatable {
    private(set) var revision = UUID()
    private var visible: [UUID: Set<UUID>] = [:]
    private var restored: [UUID: UUID] = [:]

    var records: Set<UUID> { Set(visible.keys) }

    func contains(_ item: TrashItem) -> Bool {
        visible[item.record]?.contains(item.id) == true
    }

    mutating func forget(_ item: TrashItem) {
        revision = UUID()
        visible[item.record]?.remove(item.id)
        if visible[item.record]?.isEmpty == true { visible[item.record] = nil }
    }

    mutating func apply(_ delta: TrashDelta, record: UUID, undo: Bool) {
        revision = UUID()
        switch delta {
        case .retainedFolder: break
        case .remove(let items):
            visible[record] = undo ? nil : Set(items.map(\.id))
        case .restore(let item):
            if undo {
                visible[item.record, default: []].insert(item.id)
                restored[record] = nil
            } else {
                forget(item)
                restored[record] = item.record
            }
        }
    }

    /// A restore holds the original until its own Undo expires. Deletion necessarily precedes it.
    mutating func release(_ expired: [UUID]) -> Set<UUID> {
        var candidates = Set(expired)
        for record in expired {
            if let original = restored.removeValue(forKey: record) { candidates.insert(original) }
        }
        return candidates.filter { visible[$0] == nil && !restored.values.contains($0) }
    }
}
