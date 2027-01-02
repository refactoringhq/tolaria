import Foundation

extension MarkdownImportSession {
    enum Completion { case imported, rolledBack }

    func complete(
        _ review: MarkdownImport, in model: Workspace, using operations: VaultOperations
    ) async throws -> Completion {
        let result = try await resolve(review, in: model, using: operations)
        guard model.active == review.vault, model.operations === operations else { throw MarkdownImport.Failure.stale }
        if confirmedRollback(result, for: review) { return .rolledBack }
        guard result.completedSubmission == review.id else {
            if result.needsRefresh || result.preferencesUpdated { try await model.reflect(result) }
            throw MarkdownImport.Failure.stale
        }
        remember(.published(result))
        try await show(result, for: review, in: model)
        return .imported
    }

    private func confirmedRollback(_ result: VaultChange, for review: MarkdownImport) -> Bool {
        guard case .accepted(let record) = receipt, result.completedSubmission == nil else { return false }
        return record == review.id && result.rolledBackSubmission == record
    }

    private func resolve(
        _ review: MarkdownImport, in model: Workspace, using operations: VaultOperations
    ) async throws -> VaultChange {
        switch receipt {
        case .published(let change): return change
        case .accepted(let record):
            guard record == review.id else { throw WorkspaceFileError.externalChange }
            if let last = model.lastOperation, last.completedSubmission == record { return last }
            // Only a live recovery can prove rollback. A cached last operation
            // may still carry a rollback ID from an earlier attempt.
            return try await operations.recover()
        case nil:
            return try await publish(review, in: model, using: operations)
        }
    }

    private func publish(
        _ review: MarkdownImport, in model: Workspace, using operations: VaultOperations
    ) async throws -> VaultChange {
        if let prior = try await model.recoverOperations() {
            guard prior.completedSubmission == review.id else { throw MarkdownImport.Failure.stale }
            return prior
        }
        try await model.discardPristine()
        try await model.preserveExclusions()
        try Task.checkCancellation()
        guard model.active == review.vault, model.operations === operations,
              !chosen.isEmpty else { throw MarkdownImport.Failure.stale }
        let result = try await operations.importMarkdown(review, selected: selected)
        try record(result, for: review)
        return result
    }

    private func record(_ result: VaultChange, for review: MarkdownImport) throws {
        if result.completedSubmission == review.id {
            remember(.published(result))
            #if DEBUG && targetEnvironment(simulator)
            if MarkdownImportFixture.enabled { throw CocoaError(.fileReadUnknown) }
            #endif
        } else if !result.resumedAction {
            // An unrecognized receipt must never send the same files again.
            remember(.accepted(review.id))
        }
    }

    private func show(_ result: VaultChange, for review: MarkdownImport, in model: Workspace) async throws {
        if model.lastOperation?.completedSubmission == review.id {
            try await model.reload()
        } else {
            try await model.reflect(result)
        }
        let paths = chosen.map(\.path)
        let notes = paths.compactMap { model.library[$0] }
        guard model.active == review.vault, let disk = model.disk,
              result.changedPaths == Set(paths), notes.count == paths.count,
              let first = notes.first, notes.allSatisfy({ review.matches(note: $0) }) else {
            throw WorkspaceFileError.externalChange
        }
        if let editor = model.editor { model.history.remember(editor.visitPosition, for: editor.note.path) }
        model.revealCollection(first.inInbox ? .inbox : first.archived ? .archive : .all, archived: false)
        model.display(EditorSession(note: first, disk: disk))
        model.rememberVisit(first.path, visit: model.recentSearches.begin(eligible: !first.archived))
        model.tabletReveal = first.path
        model.feedback = VaultFeedback(markdownImport: result)
        model.state.telemetry.capture(.markdownImported)
    }
}
