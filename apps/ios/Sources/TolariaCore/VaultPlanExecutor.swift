import Foundation

struct VaultPlanExecutor {
    struct SupersededProperty: Error {}
    struct SupersededViewOrder: Error {}
    struct SupersededFile: Error {}

    let store: WorkspaceTextRecovery
    let record: URL
    let plan: VaultOperationPlan
    let undo: Bool
    let settings: VaultListStore
    var submission: UUID?
    var continuity = LocalUndoContinuity()
    var repeatedDraft: LocalUndoDraft?
    var repeatedBatch: LocalUndoBatch?

    private var restoredIdentity: LocalVersionIdentity? {
        guard let original = plan.restoredCopyIdentity, let path = plan.created.first else { return nil }
        return continuity.current(original, at: path)
    }

    var count: Int {
        plan.fileSteps + (plan.preferences == nil ? 0 : 1)
    }

    // Both directions of a batch move finish all exclusive renames before
    // publishing any links. A collision can still roll back the completed prefix.
    var textAtOldPaths: Bool { undo && plan.batchRoot != nil }

    private var textStep: Int {
        undo && !textAtOldPaths ? count - 1 - plan.transfers.count : plan.transfers.count
    }

    private func planIndex(for step: Int) -> Int {
        guard textAtOldPaths else { return undo ? count - 1 - step : step }
        return step == textStep ? step : plan.transfers.count - 1 - step
    }

    mutating func prepareRepeat(_ id: UUID, in directory: URL, step: Int, continuity: LocalUndoContinuity?) throws {
        self.continuity = continuity ?? LocalUndoContinuity()
        guard step <= textStep else { return }
        repeatedDraft = try LocalUndoDraft(record: id, directory: directory, executor: self)
        repeatedBatch = LocalUndoBatch(self)
    }

    // Only the coordinated text step can observe replacements.
    func updatedContinuity(at step: Int) -> LocalUndoContinuity? {
        guard step == textStep else { return nil }
        if let repeatedBatch { return repeatedBatch.updating(continuity, undo: undo) }
        guard let repeatedDraft else { return nil }
        var update = continuity
        update.record(repeatedDraft)
        return update
    }

    func preflight() throws {
        try plan.validateComposition()
        if repeatedDraft?.unchanged == false { throw WorkspaceFileError.externalChange }
        if let edit = plan.preferences { try settings.applyLocked(edit, undo: undo, execute: false) }
        try validateImport()
        let replacements = try undoReplacements()
        for transfer in plan.transfers { try preflight(transfer, replacing: replacements) }
        try verifyText(beforeMoving: true)
    }

    private func preflight(_ transfer: VaultTransfer, replacing replacements: [String: Data]) throws {
        let pair = try endpoints(transfer)
        if let expected = restoredIdentity, LocalVersionIdentity(pair.source) != expected {
            throw WorkspaceFileError.externalChange
        }
        try verifyImport(transfer, at: pair.source)
        let projected = try workspaceEntryFingerprint(pair.source, replacingFiles: replacements)
        guard !undo || transfer.after != nil, try projected == transferFingerprint(transfer),
              try availableDestination(pair.destination) else { throw WorkspaceFileError.externalChange }
    }

    private func transferFingerprint(_ transfer: VaultTransfer) throws -> WorkspaceEntryFingerprint {
        guard textAtOldPaths else { return transfer.before }
        guard let after = transfer.after else { throw WorkspaceTextRecoveryError.invalidRecord }
        return after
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
        guard undo, !textAtOldPaths, !plan.transfers.isEmpty else { return [:] }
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
        let index = planIndex(for: step)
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
        try validateImport(completed: true)
        var result = plan
        let outputs = plan.batchOutput
        for (index, transfer) in plan.transfers.enumerated() {
            let fingerprint = try completedTransfer(transfer)
            if !undo {
                result.transfers[index].after = plan.approvedOutput(for: transfer, observed: fingerprint,
                                                                   rewrites: outputs)
            }
        }
        return result
    }

    private func completedTransfer(_ transfer: VaultTransfer) throws -> WorkspaceEntryFingerprint {
        let target = try endpoints(transfer).destination
        // A persisted final step skips relocate on replay. The file may have vanished or changed since then.
        if let expected = restoredIdentity {
            guard LocalVersionIdentity(target) == expected, try workspaceEntryFingerprint(target) == transfer.before,
                  LocalVersionIdentity(target) == expected else { throw SupersededFile() }
            return transfer.before
        }
        guard let fingerprint = try workspaceEntryFingerprint(target), !undo || fingerprint == transfer.before else {
            throw WorkspaceFileError.externalChange
        }
        return fingerprint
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

    struct BatchTransfer {
        let source: URL
        let destination: URL
        let fingerprint: WorkspaceEntryFingerprint
    }

    func batchTransfer(at step: Int) throws -> BatchTransfer {
        let transfer = plan.transfers[planIndex(for: step)]
        try plan.validateBatchTransfer(transfer)
        let pair = try endpoints(transfer)
        return try BatchTransfer(source: pair.source, destination: pair.destination,
                                 fingerprint: transferFingerprint(transfer))
    }

    private func relocate(_ transfer: VaultTransfer) throws {
        let pair = try endpoints(transfer)
        let fingerprint = try transferFingerprint(transfer)
        try coordinateWorkspaceRelocation(pair.source, pair.destination) {
            try plan.requireBatchRoot(store.root)
            let current = try endpoints(transfer)
            let before = try workspaceEntryFingerprint(current.source)
            let after = try workspaceEntryFingerprint(current.destination)
            try verifyImport(transfer, at: before == nil ? current.destination : current.source)
            if let expected = restoredIdentity {
                // Replay may find the original at its destination and an unrelated replacement at its old path.
                if after == transfer.before, LocalVersionIdentity(current.destination) == expected { return }
                guard before == transfer.before, after == nil, LocalVersionIdentity(current.source) == expected else {
                    throw SupersededFile()
                }
            }
            // A crash can land after the exclusive rename but before the progress record.
            if before == nil, after == fingerprint { return }
            guard before == fingerprint, after == nil else { throw WorkspaceFileError.externalChange }
            try relocateWorkspaceEntry(current.source, current.destination)
        }
    }

    private func verifyText(beforeMoving: Bool, expectingAfter: Bool = false) throws {
        for edit in plan.edits {
            let path = (beforeMoving ? !undo : textAtOldPaths) ? edit.oldPath : edit.path
            let file = try workspaceFileURL(root: store.root, path: path)
            guard try Data(contentsOf: file) == (undo || expectingAfter ? edit.after : edit.before) else {
                throw WorkspaceFileError.externalChange
            }
        }
    }

    private func replaceText(_ identifier: UUID) throws {
        let changes = try plan.edits.map { edit in
            guard let value = workspaceUTF8(undo ? edit.before : edit.after) else {
                throw WorkspaceTextRecoveryError.invalidRecord
            }
            return WorkspaceTextChange(path: textAtOldPaths ? edit.oldPath : edit.path, content: value)
        }
        var writer = store
        writer.expectedRoot = plan.batchRoot ?? plan.relocationRoot
        writer.afterStage = { stage in
            if stage == .prepared { try verifyPendingText() }
        }
        let capture = repeatedDraft?.capture ?? submissionCapture
        let batch = repeatedBatch ?? LocalUndoBatch(self)
        if let draft = repeatedDraft {
            writer.verifySingleReplay = {
                guard draft.unchanged else { throw SupersededFile() }
            }
        }
        try writer.publishPreservingDates(changes, identifier: identifier.uuidString,
                                          observer: capture?.observe ?? batch?.observe)
        if let submission {
            capture?.publish(record: submission, in: record.deletingLastPathComponent(), undoOnly: true)
            batch?.publish()
        }
    }

    private var submissionCapture: LocalVersionCapture? {
        guard submission != nil, let edit = LocalUndoDraft.standaloneEdit(plan) else { return nil }
        return LocalVersionCapture(root: store.root, path: edit.path)
    }

    private func verifyPendingText() throws {
        if repeatedDraft?.unchanged == false { throw SupersededFile() }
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
