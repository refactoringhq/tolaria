import Foundation

struct VaultPlanExecutor {
    struct SupersededProperty: Error {}
    struct SupersededViewOrder: Error {}

    let store: WorkspaceTextRecovery
    let record: URL
    let plan: VaultOperationPlan
    let undo: Bool
    let settings: VaultListStore

    var count: Int {
        plan.fileSteps + (plan.preferences == nil ? 0 : 1)
    }

    func preflight() throws {
        try plan.validateComposition()
        if let edit = plan.preferences { try settings.applyLocked(edit, undo: undo, execute: false) }
        let replacements = try undoReplacements()
        for transfer in plan.transfers {
            let pair = try endpoints(transfer)
            let projected = try workspaceEntryFingerprint(pair.source, replacingFiles: replacements)
            guard !undo || transfer.after != nil, projected == transfer.before,
                  try availableDestination(pair.destination) else {
                throw WorkspaceFileError.externalChange
            }
        }
        try verifyText(beforeMoving: true)
    }

    private func availableDestination(_ file: URL) throws -> Bool {
        let parent = file.deletingLastPathComponent()
        let attributes = try? FileManager.default.attributesOfItem(atPath: parent.path)
        guard attributes?[.type] as? FileAttributeType == .typeDirectory else { return false }
        return try workspaceEntryFingerprint(file) == nil
    }

    // Recovery may have observed unrelated changes after the text receipt was written.
    // Check the exact tree that relocation will see before undo publishes any links.
    private func undoReplacements() throws -> [String: Data] {
        guard undo, !plan.transfers.isEmpty else { return [:] }
        var files: [String: Data] = [:]
        for edit in plan.edits {
            let file = try workspaceFileURL(root: store.root, path: edit.path)
            files[file.path] = edit.before
        }
        return files
    }

    func execute(step: Int, identifier: UUID) throws {
        guard step >= 0, step < count else { throw WorkspaceTextRecoveryError.invalidRecord }
        try plan.validateComposition()
        // Publish settings last. Undo reverses the same steps, including any title move.
        let index = undo ? count - 1 - step : step
        if let edit = plan.preferences, index == count - 1 {
            try publishPreferences(edit)
        } else if index == plan.transfers.count {
            try replaceText(identifier)
        } else {
            try relocate(plan.transfers[index])
        }
    }

    func completed() throws -> VaultOperationPlan {
        try plan.validateComposition()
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

    private func publishPreferences(_ edit: PreferenceRevision) throws {
        // A text receipt proves the write finished, not that an external editor
        // has left the note alone while the app was closed.
        if !undo, plan.propertyPath != nil {
            do {
                try verifyText(beforeMoving: false, expectingAfter: true)
            } catch WorkspaceFileError.externalChange, CocoaError.fileReadNoSuchFile {
                return try checkSupersededProperty(edit)
            }
        }
        try settings.applyLocked(edit, undo: undo, execute: true)
    }

    private func checkSupersededProperty(_ edit: PreferenceRevision) throws {
        let current = try settings.read()
        guard current.origin == edit.origin else { throw WorkspaceFileError.externalChange }
        if current.bytes == edit.after { return }
        guard plan.transfers.isEmpty, plan.edits.count == 1 else { throw WorkspaceFileError.externalChange }
        throw SupersededProperty()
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

    private func verifyText(beforeMoving: Bool, expectingAfter: Bool = false) throws {
        for edit in plan.edits {
            let path = beforeMoving && !undo ? edit.oldPath : edit.path
            let file = try workspaceFileURL(root: store.root, path: path)
            guard try Data(contentsOf: file) == (undo || expectingAfter ? edit.after : edit.before) else {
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
            if stage == .prepared { try verifyPendingText() }
        }
        try writer.publishPreservingDates(changes, identifier: identifier.uuidString)
    }

    private func verifyPendingText() throws {
        do {
            try verifyText(beforeMoving: false)
        } catch WorkspaceFileError.externalChange, CocoaError.fileReadNoSuchFile {
            // At .prepared no text has been published. A separately published
            // view can stand alone if a legacy view changed during the gap.
            guard !undo, plan.isAppendingView else { throw WorkspaceFileError.externalChange }
            throw SupersededViewOrder()
        }
    }
}
