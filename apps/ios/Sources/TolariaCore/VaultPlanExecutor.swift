import Foundation

struct VaultPlanExecutor {
    let store: WorkspaceTextRecovery
    let record: URL
    let plan: VaultOperationPlan
    let undo: Bool
    let settings: VaultListStore

    var count: Int {
        if plan.preferences != nil { return 1 }
        return plan.transfers.count + (plan.edits.isEmpty ? 0 : 1)
    }

    func preflight() throws {
        if let edit = plan.preferences { return try checkPreferences(edit, execute: false) }
        for transfer in plan.transfers {
            let pair = try endpoints(transfer)
            let expected = undo ? transfer.after : transfer.before
            guard let expected, try workspaceEntryFingerprint(pair.source) == expected,
                  try workspaceEntryFingerprint(pair.destination) == nil else {
                throw WorkspaceFileError.externalChange
            }
        }
        try verifyText(beforeMoving: true)
    }

    func execute(step: Int, identifier: UUID) throws {
        guard step >= 0, step < count else { throw WorkspaceTextRecoveryError.invalidRecord }
        if let edit = plan.preferences { return try checkPreferences(edit, execute: true) }
        let index = undo ? count - 1 - step : step
        if index == plan.transfers.count {
            try replaceText(identifier)
        } else {
            try relocate(plan.transfers[index])
        }
    }

    func completed() throws -> VaultOperationPlan {
        var result = plan
        for (index, transfer) in plan.transfers.enumerated() {
            let target = try endpoints(transfer).destination
            guard let fingerprint = try workspaceEntryFingerprint(target) else {
                throw WorkspaceFileError.externalChange
            }
            guard !undo || fingerprint == transfer.before else { throw WorkspaceFileError.externalChange }
            if !undo { result.transfers[index].after = fingerprint }
        }
        return result
    }

    private func checkPreferences(_ edit: PreferenceRevision, execute: Bool) throws {
        guard plan.transfers.isEmpty, plan.edits.isEmpty else { throw WorkspaceTextRecoveryError.invalidRecord }
        try settings.applyLocked(edit, undo: undo, execute: execute)
    }

    private func endpoints(_ transfer: VaultTransfer) throws -> (source: URL, destination: URL) {
        let start = try transfer.source.url(in: store, record: record)
        let end = try transfer.destination.url(in: store, record: record)
        return undo ? (end, start) : (start, end)
    }

    private func relocate(_ transfer: VaultTransfer) throws {
        let pair = try endpoints(transfer)
        try coordinateWorkspaceRelocation(pair.source, pair.destination) {
            let current = try endpoints(transfer)
            let before = try workspaceEntryFingerprint(current.source)
            let after = try workspaceEntryFingerprint(current.destination)
            // A crash can land after the exclusive rename but before the progress record.
            if before == nil, after == transfer.before { return }
            guard before == transfer.before, after == nil else { throw WorkspaceFileError.externalChange }
            try relocateWorkspaceEntry(current.source, current.destination)
        }
    }

    private func verifyText(beforeMoving: Bool) throws {
        for edit in plan.edits {
            let path = beforeMoving && !undo ? edit.oldPath : edit.path
            let file = try workspaceFileURL(root: store.root, path: path)
            guard try Data(contentsOf: file) == (undo ? edit.after : edit.before) else {
                throw WorkspaceFileError.externalChange
            }
        }
    }

    private func replaceText(_ identifier: UUID) throws {
        let changes = try plan.edits.map { edit in
            guard let value = String(data: undo ? edit.before : edit.after, encoding: .utf8) else {
                throw WorkspaceTextRecoveryError.invalidRecord
            }
            return WorkspaceTextChange(path: edit.path, content: value)
        }
        var writer = store
        writer.afterStage = { stage in
            if stage == .prepared { try verifyText(beforeMoving: false) }
        }
        try writer.publishPreservingDates(changes, identifier: identifier.uuidString)
    }
}
