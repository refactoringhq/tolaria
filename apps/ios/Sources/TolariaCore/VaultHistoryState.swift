import Foundation

enum VaultHistoryDirection: Codable {
    case submit, undo, redo
}

struct VaultPendingAction: Codable {
    let record: UUID
    let direction: VaultHistoryDirection
    let identifier: UUID
    var step = 0
    var revertingTransfers: Bool?

    init(record: UUID, direction: VaultHistoryDirection) {
        self.record = record
        self.direction = direction
        identifier = UUID()
    }
}

struct VaultHistoryState: Codable {
    var version = 1
    var undo: [UUID] = []
    var redo: [UUID] = []
    var pending: VaultPendingAction?
    var draft: UUID?
    var continuity: LocalUndoContinuity?
    var replacementProofs: ReplacementContinuity? = ReplacementContinuity()
    var trash: TrashIndex?
    var purge: TrashPurge?
    var lastRolledBackImport: UUID?

    mutating func commit(_ request: VaultPendingAction, delta: TrashDelta?) throws -> Set<UUID> {
        let expired = try finish(request)
        if let delta {
            if trash == nil { trash = TrashIndex() }
            trash?.apply(delta, record: request.record, undo: request.direction == .undo)
        }
        return trash?.release(expired) ?? Set(expired)
    }

    mutating func finish(_ current: VaultPendingAction) throws -> [UUID] {
        pending = nil
        switch current.direction {
        case .submit:
            let expired = undo.count == 100 ? [undo.removeFirst()] : []
            undo.append(current.record)
            let discarded = redo + expired
            redo.removeAll()
            return discarded
        case .undo:
            guard undo.popLast() == current.record else { throw WorkspaceTextRecoveryError.invalidRecord }
            redo.append(current.record)
        case .redo:
            guard redo.popLast() == current.record else { throw WorkspaceTextRecoveryError.invalidRecord }
            undo.append(current.record)
        }
        return []
    }

    func change(_ plan: VaultOperationPlan, undoing: Bool) -> VaultChange {
        let inverse = Dictionary(plan.moved.map { ($1, $0) }, uniquingKeysWith: { first, _ in first })
        return VaultChange(
            moved: undoing ? inverse : plan.moved,
            deleted: undoing ? plan.created : plan.deleted,
            changedPaths: plan.changedPaths,
            canUndo: !undo.isEmpty,
            canRedo: !redo.isEmpty, preferencesUpdated: plan.preferences != nil,
            restoredNote: undoing && plan.deleted.count == 1 ? plan.deleted.first : nil
        )
    }

    static func read(from file: URL) throws -> Self {
        guard FileManager.default.fileExists(atPath: file.path) else { return Self() }
        return try decode(Data(contentsOf: file))
    }

    static func decode(_ data: Data) throws -> Self {
        var history = try JSONDecoder().decode(Self.self, from: data)
        let all = history.undo + history.redo
        guard history.version == 1, all.count <= 100, Set(all).count == all.count else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
        history.replacementProofs?.retain(Set(all))
        return history
    }
}
