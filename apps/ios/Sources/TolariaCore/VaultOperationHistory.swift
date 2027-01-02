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
    var draft: UUID?
    var continuity: LocalUndoContinuity?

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
        let history = try JSONDecoder().decode(Self.self, from: data)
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
    private(set) var replayedPendingAction = false
    private let directory: URL
    private let settings: VaultListStore
    private let file: URL
    private let afterStep: (Int) throws -> Void
    private var state: VaultHistoryState
    private var lastPlan = VaultOperationPlan()
    private var lastWasUndo = false
    private var completedSubmission: UUID?

    init(
        store: WorkspaceTextRecovery, directory: URL, settings: VaultListStore,
        retrying: UUID? = nil, recording ledger: SyncReplayLedger? = nil, afterStep: @escaping (Int) throws -> Void
    ) throws {
        self.store = store
        self.settings = settings
        self.directory = directory
        self.afterStep = afterStep
        file = try workspaceFileURL(root: directory, path: "history.json")
        state = try VaultHistoryState.read(from: file)
        replayedPendingAction = state.pending != nil
        if let pending = state.pending {
            guard state.draft == nil else { throw WorkspaceTextRecoveryError.invalidRecord }
            do {
                try finish(pending, recording: ledger)
            } catch is VaultPlanExecutor.SupersededProperty {
                try retireSupersededAction(pending)
            }
        }
        if let token = state.draft, token != retrying {
            replayedPendingAction = try finalizeDraft(token, recording: ledger)
        }
    }

    // Keep the prior history intact without replaying an obsolete request on every open.
    private func retireSupersededAction(_ pending: VaultPendingAction) throws {
        state.pending = nil
        try JSONEncoder().encode(state).write(to: file, options: .atomic)
        if pending.direction == .submit {
            try? FileManager.default.removeItem(at: folder(pending.record))
        }
    }

    var recovered: VaultChange {
        var change = state.change(lastPlan, undoing: lastWasUndo)
        change.completedSubmission = completedSubmission
        change.noteRemovalPaths = lastPlan.noteRemovalPaths
        if lastPlan.localFlag == true {
            if completedSubmission != nil { change.submittedFlags = lastPlan.edits }
            change.localFlags = lastPlan.edits.map { ListNoteReadback($0, undo: lastWasUndo) }
        }
        if completedSubmission != nil, lastPlan.edits.count == 1 {
            change.singleRevision = lastPlan.edits.first
        }
        if completedSubmission != nil, change.moved.count == 1, let destination = change.moved.values.first {
            change.relocatedContent = lastPlan.edits.first { $0.path == destination }?.after
        }
        return change
    }

    static func location(root: URL, home: URL) throws -> URL {
        let key = textRecoveryDigest(Data(try managedWorkspaceRelativePath(root.absoluteString, home: home).utf8))
        return try workspaceFileURL(root: home, path: "Library/Application Support/TolariaOperations/\(key)")
    }

    func submit(_ action: VaultOperation, catalog: VaultOperationCatalog, tracking: Bool) throws -> VaultChange {
        try submit(tracking: tracking) { try VaultOperationPlan(action: action, catalog: catalog, record: $0) }
    }

    func submit(_ edit: PreparedListEdit) throws -> VaultChange {
        try submit(tracking: true) { _ in try edit.plan(in: store.root) }
    }

    func customize(_ edit: PreferenceRevision) throws -> VaultChange {
        try submit { _ in
            var plan = VaultOperationPlan()
            if edit.before != edit.after { plan.preferences = edit }
            return plan
        }
    }

    func discard(_ note: Note) throws -> VaultChange {
        try submit { _ in
            var plan = VaultOperationPlan()
            let source = try workspaceFileURL(root: store.root, path: note.path)
            let transfer = try VaultTransfer(from: .file(note.path), to: .archive(UUID()), observing: source)
            guard try Data(contentsOf: source) == Data(note.source.utf8) else {
                throw WorkspaceFileError.externalChange
            }
            plan.transfers = [transfer]
            plan.deleted.insert(note.path)
            return plan
        }
    }

    func create(_ notes: [Note], restoredPath: String? = nil) throws -> VaultChange {
        try submit { record in
            var plan = VaultOperationPlan()
            var names = Set<String>()
            for note in notes {
                let destination = try workspaceFileURL(root: store.root, path: note.path)
                guard note.path.isMarkdownPath, names.insert(note.path.lowercased()).inserted,
                      VaultOperationCatalog.validName(destination.lastPathComponent) else {
                    throw WorkspaceFileError.invalidPath
                }
                try requireWorkspaceMutationRoot(destination.deletingLastPathComponent())
                try plan.stageNewFile(note, record: record)
            }
            if let restoredPath { try plan.bindRestoredCopy(restoredPath, in: store, record: record) }
            return plan
        }
    }

    private func submit(tracking: Bool = false, _ construct: (URL) throws -> VaultOperationPlan) throws -> VaultChange {
        let request = VaultPendingAction(record: UUID(), direction: .submit)
        let record = try folder(request.record)
        try FileManager.default.createDirectory(at: record, withIntermediateDirectories: true)
        var published = false
        defer {
            if !published { try? FileManager.default.removeItem(at: record) }
        }
        let plan = try construct(record)
        if plan.empty { return recovered }
        try save(plan, at: record)
        try prepare(request, plan: plan)
        published = true
        do {
            try finish(request)
        } catch where tracking {
            throw InterruptedSubmission(record: request.record)
        }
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
        let protection = VaultUploadProtection(directory: directory)
        try protection.carry(plan.moved, undo: request.direction == .undo)
        try publish(request)
    }

    private func publish(_ request: VaultPendingAction) throws {
        state.pending = request
        try JSONEncoder().encode(state).write(to: file, options: .atomic)
    }

    private func finish(_ request: VaultPendingAction, recording ledger: SyncReplayLedger? = nil) throws {
        do {
            let engine = try executor(request, plan: load(request.record))
            try finish(request, with: engine, recording: ledger)
        } catch is VaultPlanExecutor.SupersededFile {
            try retireSupersededAction(request)
            if !replayedPendingAction { throw WorkspaceFileError.externalChange }
        }
    }

    private func finish(_ request: VaultPendingAction, with engine: VaultPlanExecutor,
                        recording ledger: SyncReplayLedger?) throws {
        var cursor = request
        guard (0...engine.count).contains(cursor.step) else { throw WorkspaceTextRecoveryError.invalidRecord }
        while cursor.step < engine.count {
            do {
                try engine.execute(step: cursor.step, identifier: cursor.identifier)
            } catch is VaultPlanExecutor.SupersededViewOrder {
                // The transfer is durable. A retry or Undo must now concern
                // only the new view, never the concurrent writer's metadata.
                var published = engine.plan
                published.edits.removeAll()
                try save(published, at: engine.record)
                return try finish(cursor, recording: ledger)
            }
            if let update = engine.updatedContinuity {
                state.continuity = update
                try publish(cursor)
            }
            try afterStep(cursor.step)
            cursor.step += 1
            try publish(cursor)
        }
        lastPlan = try engine.completed()
        lastWasUndo = engine.undo
        if !lastWasUndo { try save(lastPlan, at: engine.record) }
        try commitState(request, recording: ledger)
        if request.direction == .submit { completedSubmission = request.record }
    }

    private func commitState(_ request: VaultPendingAction, recording ledger: SyncReplayLedger?) throws {
        _ = try ledger?.prepare(lastPlan.changedPaths)
        let expired = try state.finish(request)
        try JSONEncoder().encode(state).write(to: file, options: .atomic)
        for id in expired { try? FileManager.default.removeItem(at: folder(id)) }
    }

    /// Persist the exact preimage before the text journal can change the document.
    /// A retry carries the same identifier as the completed text receipt.
    func stageDraft(_ write: DraftWrite, requiresUndoProof: Bool = false) throws {
        if state.undo.last == write.token { return }
        guard !state.undo.contains(write.token), !state.redo.contains(write.token) else {
            throw WorkspaceFileError.externalChange
        }
        let record = try folder(write.token)
        try FileManager.default.createDirectory(at: record, withIntermediateDirectories: true)
        let revision = VaultRevisionRequest(path: write.path, before: write.expected, after: write.content)
        var plan = VaultOperationPlan()
        plan.edits = [VaultRevision(literal: revision)]
        if requiresUndoProof { plan.requiresUndoProof = true }
        try save(plan, at: record)
        state.draft = write.token
        try JSONEncoder().encode(state).write(to: file, options: .atomic)
    }

    func confirmDraft(_ write: DraftWrite) throws -> VaultChange {
        if state.undo.last == write.token { return recovered }
        guard try finalizeDraft(write.token) else { throw WorkspaceFileError.externalChange }
        return recovered
    }

    private func finalizeDraft(_ token: UUID, recording ledger: SyncReplayLedger? = nil) throws -> Bool {
        guard state.draft == token else { throw WorkspaceTextRecoveryError.invalidRecord }
        let plan = try load(token)
        state.draft = nil
        guard try recorded(plan, token: token) else {
            guard let edit = plan.edits.first else { throw WorkspaceTextRecoveryError.invalidRecord }
            if try !TransferDraft.supersedes(edit, in: directory) {
                let copy = try DraftRescue.restore(edit.after, token: token, root: store.root, directory: directory)
                _ = try ledger?.prepare([copy])
            }
            try JSONEncoder().encode(state).write(to: file, options: .atomic)
            try? FileManager.default.removeItem(at: folder(token))
            return false
        }
        lastPlan = plan
        lastWasUndo = false
        try commitState(VaultPendingAction(record: token, direction: .submit), recording: ledger)
        return true
    }

    private func recorded(_ plan: VaultOperationPlan, token: UUID) throws -> Bool {
        guard plan.edits.count == 1, let edit = plan.edits.first, plan.transfers.isEmpty,
              plan.preferences == nil else { throw WorkspaceTextRecoveryError.invalidRecord }
        guard FileManager.default.fileExists(atPath: store.receipt.path) else { return false }
        let receipt = try CompletedWorkspaceText.read(Data(contentsOf: store.receipt))
        guard receipt.identifier == token.uuidString else { return false }
        let fingerprint = WorkspaceTextFingerprint(path: edit.path, digest: textRecoveryDigest(edit.after))
        guard receipt.entries == [fingerprint] else { throw WorkspaceTextRecoveryError.invalidRecord }
        return true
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

extension VaultOperationHistory {
    private func executor(_ request: VaultPendingAction, plan: VaultOperationPlan) throws -> VaultPlanExecutor {
        var engine = VaultPlanExecutor(store: store, record: try folder(request.record), plan: plan,
                                       undo: request.direction == .undo, settings: settings)
        engine.submission = request.direction == .submit ? request.record : nil
        guard engine.submission == nil else { return engine }
        try engine.prepareRepeat(request.record, in: directory, step: request.step, continuity: state.continuity)
        return engine
    }

    static func retireDraft(_ token: UUID, at directory: URL) throws {
        let file = try workspaceFileURL(root: directory, path: "history.json")
        var state = try VaultHistoryState.read(from: file)
        guard state.draft == token else { return }
        state.draft = nil
        try JSONEncoder().encode(state).write(to: file, options: .atomic)
        try? FileManager.default.removeItem(at: workspaceFileURL(root: directory, path: token.uuidString))
    }

    /// Removal must not implicitly replay a draft or an interrupted operation.
    static func requireSettled(at directory: URL) throws {
        let file = try workspaceFileURL(root: directory, path: "history.json")
        let current = try VaultHistoryState.read(from: file)
        guard current.pending == nil, current.draft == nil else { throw WorkspaceFileError.externalChange }
    }

    /// Only published, applied records are candidates. Never replay a pending change to inspect it.
    static func settledUndoIDs(in data: Data) throws -> [UUID] {
        let state = try VaultHistoryState.decode(data)
        guard state.pending == nil, state.draft == nil else { throw WorkspaceFileError.externalChange }
        return state.undo
    }

    /// Inspect a blocked editor save without running any history steps.
    static func stagedDraft(_ token: UUID, at directory: URL) throws -> VaultRevision {
        let file = try workspaceFileURL(root: directory, path: "history.json")
        let history = try VaultHistoryState.read(from: file)
        guard history.pending == nil, history.draft == token,
              !history.undo.contains(token), !history.redo.contains(token) else {
            throw WorkspaceFileError.externalChange
        }
        let planFile = try workspaceFileURL(root: directory, path: token.uuidString + "/plan.json")
        let plan = try JSONDecoder().decode(VaultOperationPlan.self, from: Data(contentsOf: planFile))
        guard plan.edits.count == 1, let edit = plan.edits.first, edit.path == edit.oldPath,
              plan.transfers.isEmpty, plan.preferences == nil, plan.propertyPath == nil,
              plan.moved.isEmpty, plan.deleted.isEmpty, plan.created.isEmpty, plan.localFlag == nil else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
        return edit
    }
}
