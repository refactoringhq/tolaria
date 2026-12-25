import Foundation

private enum VaultHistoryDirection: Codable {
    case submit, undo, redo
}

private struct VaultPendingAction: Codable {
    let record: UUID
    let direction: VaultHistoryDirection
    let identifier: UUID
    var step = 0

    init(record: UUID, direction: VaultHistoryDirection) {
        self.record = record
        self.direction = direction
        identifier = UUID()
    }
}

private struct VaultHistoryState: Codable {
    var version = 1
    var undo: [UUID] = []
    var redo: [UUID] = []
    var pending: VaultPendingAction?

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
            canRedo: !redo.isEmpty
        )
    }

    static func read(from file: URL) throws -> Self {
        guard FileManager.default.fileExists(atPath: file.path) else { return Self() }
        let history = try JSONDecoder().decode(Self.self, from: Data(contentsOf: file))
        let all = history.undo + history.redo
        guard history.version == 1, all.count <= 100, Set(all).count == all.count else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
        return history
    }
}

/// All access, including recovery, runs under the same recursive lock as ordinary saves.
/// Only the current edit's bytes are loaded. Removed entries stay outside the vault.
final class VaultOperationHistory {
    let store: WorkspaceTextRecovery
    private let directory: URL
    private let file: URL
    private let afterStep: (Int) throws -> Void
    private var state: VaultHistoryState
    private var lastPlan = VaultOperationPlan()
    private var lastWasUndo = false

    init(store: WorkspaceTextRecovery, directory: URL, afterStep: @escaping (Int) throws -> Void) throws {
        self.store = store
        self.directory = directory
        self.afterStep = afterStep
        file = try workspaceFileURL(root: directory, path: "history.json")
        state = try VaultHistoryState.read(from: file)
        if let pending = state.pending { try finish(pending) }
    }

    var recovered: VaultChange { state.change(lastPlan, undoing: lastWasUndo) }

    func submit(_ action: VaultOperation, catalog: VaultOperationCatalog) throws -> VaultChange {
        let request = VaultPendingAction(record: UUID(), direction: .submit)
        let record = try folder(request.record)
        try FileManager.default.createDirectory(at: record, withIntermediateDirectories: true)
        var published = false
        defer {
            if !published { try? FileManager.default.removeItem(at: record) }
        }
        let plan = try VaultOperationPlan(action: action, catalog: catalog, record: record)
        if plan.empty { return recovered }
        try save(plan, at: record)
        try prepare(request, plan: plan)
        published = true
        try finish(request)
        return recovered
    }

    func repeatAction(undo: Bool) throws -> VaultChange {
        guard let id = (undo ? state.undo : state.redo).last else { return recovered }
        let request = VaultPendingAction(record: id, direction: undo ? .undo : .redo)
        try prepare(request, plan: load(id))
        try finish(request)
        return recovered
    }

    private func prepare(_ request: VaultPendingAction, plan: VaultOperationPlan) throws {
        try Task.checkCancellation()
        try executor(request, plan: plan).preflight()
        try publish(request)
    }

    private func publish(_ request: VaultPendingAction) throws {
        state.pending = request
        try JSONEncoder().encode(state).write(to: file, options: .atomic)
    }

    private func executor(_ request: VaultPendingAction, plan: VaultOperationPlan) throws -> VaultPlanExecutor {
        let url = try folder(request.record)
        return VaultPlanExecutor(store: store, record: url, plan: plan, undo: request.direction == .undo)
    }

    private func finish(_ request: VaultPendingAction) throws {
        let engine = try executor(request, plan: load(request.record))
        var cursor = request
        guard (0...engine.count).contains(cursor.step) else { throw WorkspaceTextRecoveryError.invalidRecord }
        while cursor.step < engine.count {
            try engine.execute(step: cursor.step, identifier: cursor.identifier)
            try afterStep(cursor.step)
            cursor.step += 1
            try publish(cursor)
        }
        lastPlan = try engine.completed()
        lastWasUndo = engine.undo
        if !lastWasUndo { try save(lastPlan, at: engine.record) }
        let expired = try state.finish(request)
        try JSONEncoder().encode(state).write(to: file, options: .atomic)
        for id in expired { try? FileManager.default.removeItem(at: folder(id)) }
    }

    private func folder(_ id: UUID) throws -> URL {
        try workspaceFileURL(root: directory, path: id.uuidString)
    }

    private func load(_ id: UUID) throws -> VaultOperationPlan {
        let url = try workspaceFileURL(root: folder(id), path: "plan.json")
        return try JSONDecoder().decode(VaultOperationPlan.self, from: Data(contentsOf: url))
    }

    private func save(_ plan: VaultOperationPlan, at record: URL) throws {
        let url = try workspaceFileURL(root: record, path: "plan.json")
        try JSONEncoder().encode(plan).write(to: url, options: .atomic)
    }
}
