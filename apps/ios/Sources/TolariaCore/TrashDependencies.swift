import Foundation

/// A purged document can never satisfy an earlier edit's Undo precondition. Walk backwards
/// from its own deletion only, so a newer note that reuses the same path keeps its history.
struct TrashDependencies {
    private(set) var retired = Set<UUID>()
    private(set) var retained = Set<UUID>()
    private(set) var items: [TrashItem]
    private(set) var replacementPaths = [UUID: String]()
    private var paths = Set<String>()

    init(_ item: TrashItem, undo: [UUID], directory: URL, load: (UUID) throws -> VaultOperationPlan) throws {
        items = [item]
        guard let start = undo.firstIndex(of: item.record) else {
            retired.insert(item.record)
            return
        }
        var lineage = PurgeLineage(item, in: directory)
        for record in undo[...start].reversed() {
            try Task.checkCancellation()
            let plan = try load(record)
            if record != item.record {
                lineage = lineage?.before(plan, record: record, authorizing: &replacementPaths)
            }
            let members = items.filter { $0.record == record }
            if members.isEmpty {
                track(plan, record: record)
            } else {
                try preserveRemainder(plan, members: members, in: directory, record: record)
            }
        }
    }

    private mutating func track(_ plan: VaultOperationPlan, record: UUID) {
        let dependencies = plan.created.union(plan.moved.values).union(plan.edits.map(\.path))
        guard !dependencies.isDisjoint(with: paths) else { return }
        retired.insert(record)
        // The text batch is indivisible. A rename takes the dependency back to its prior path.
        // The sibling remains at its new location. Its parent can no longer be undone as empty.
        for sibling in plan.moved.values where !paths.contains(sibling) {
            keepParents(of: sibling)
        }
        paths.formUnion(plan.edits.map(\.oldPath))
        paths.subtract(plan.created)
        paths.subtract(plan.moved.values)
        paths.formUnion(plan.moved.keys)
        if case .restore(let prior) = plan.trash { items.append(prior) }
    }

    private mutating func keepParents(of path: String) {
        var prefix = (path as NSString).deletingLastPathComponent
        while !prefix.isEmpty {
            paths.insert(prefix)
            prefix = (prefix as NSString).deletingLastPathComponent
        }
    }

    private mutating func preserveRemainder(
        _ plan: VaultOperationPlan, members: [TrashItem], in directory: URL, record: UUID
    ) throws {
        paths.formUnion(members.map(\.path))
        if plan.transfers.count > members.count || plan.transfers.first?.before.directory == true {
            for member in members { try member.checkArchive(in: directory, plan: plan) }
            retained.insert(record)
        } else {
            retired.insert(record)
        }
    }
}

/// Retiring an indivisible edit can invalidate Undo for many other notes.
/// Only the purged file's own chain may release a replacement slot now.
private struct PurgeLineage {
    private let vault: WorkspaceDirectoryIdentity
    private var path: String
    private var identity: LocalVersionIdentity
    private var digest: String

    init?(_ item: TrashItem, in directory: URL) {
        guard let file = try? item.file(in: directory), let archived = LocalVersionIdentity(file) else { return nil }
        vault = item.vault
        path = item.path
        identity = archived
        digest = item.digest
    }

    func before(
        _ plan: VaultOperationPlan, record: UUID, authorizing paths: inout [UUID: String]
    ) -> Self? {
        guard !plan.created.contains(path), !plan.deleted.contains(path) else { return nil }
        let matches = plan.edits.indices.filter { plan.edits[$0].path == path }
        guard let index = matches.first else { return beforeMove(plan) }
        guard matches.count == 1, let slots = plan.replacement, slots.entries.count == plan.edits.count,
              plan.relocationRoot == vault, plan.moved.isEmpty, slots.retirement == nil else { return nil }
        let edit = plan.edits[index]
        let entry = slots.entries[index]
        guard edit.path.utf8.elementsEqual(path.utf8), edit.oldPath.utf8.elementsEqual(path.utf8),
              entry.revised == identity, textRecoveryDigest(edit.after) == digest else { return nil }
        paths[record] = path
        var earlier = self
        earlier.identity = entry.original
        earlier.digest = textRecoveryDigest(edit.before)
        return earlier
    }

    private func beforeMove(_ plan: VaultOperationPlan) -> Self? {
        let moves = plan.moved.filter { $0.value == path }
        guard let move = moves.first else { return plan.moved[path] == nil ? self : nil }
        guard moves.count == 1, move.value.utf8.elementsEqual(path.utf8),
              (plan.batchRoot ?? plan.relocationRoot) == vault else { return nil }
        var earlier = self
        earlier.path = move.key
        return earlier
    }
}
