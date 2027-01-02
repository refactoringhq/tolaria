import Foundation

/// A purged document can never satisfy an earlier edit's Undo precondition. Walk backwards
/// from its own deletion only, so a newer note that reuses the same path keeps its history.
struct TrashDependencies {
    private(set) var retired = Set<UUID>()
    private(set) var retained = Set<UUID>()
    private(set) var items: [TrashItem]
    private var paths = Set<String>()

    init(_ item: TrashItem, undo: [UUID], directory: URL, load: (UUID) throws -> VaultOperationPlan) throws {
        items = [item]
        guard let start = undo.firstIndex(of: item.record) else {
            retired.insert(item.record)
            return
        }
        for record in undo[...start].reversed() {
            try Task.checkCancellation()
            let plan = try load(record)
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
