import Foundation
import Observation

struct VaultReplacementScope: Identifiable {
    let id = UUID()
    let vault: Vault
    let request: QuickFindRequest
    let title: String
}

@MainActor @Observable
final class VaultReplacementSession {
    let scope: VaultReplacementScope
    var find: String
    var replacement = ""
    private(set) var review: VaultReplacement?
    private(set) var scanning = false
    private(set) var issue: String?
    private(set) var stopped: String?
    private var submitted: (change: VaultChange?, paths: Set<String>)?

    var canRefresh: Bool { submitted != nil }

    init(scope: VaultReplacementScope) {
        self.scope = scope
        find = scope.request.text
    }

    var query: VaultReplacementQuery {
        VaultReplacementQuery(find: find, replacement: replacement, archived: scope.request.archived,
                              within: scope.request.paths)
    }

    func edit() { review = nil }

    func start() {
        guard stopped == nil, !scanning, review == nil, query.valid else { return }
        issue = nil
        scanning = true
    }

    func scan(in model: Workspace) async {
        guard scanning else { return }
        defer { scanning = false }
        let notes = model.library.notes
        let input = query
        let root = scope.vault.root
        do {
            try requireScope(in: model)
            let result = try await ReaderWork.run { try input.review(notes, root: root) }
            try requireScope(in: model)
            if result.changes.isEmpty { issue = "editor.find.noMatches" } else { review = result }
        } catch VaultReplacement.Failure.limit {
            issue = "mobile.native.replaceLimit"
        } catch VaultReplacement.Failure.invalid {
            issue = "inspector.empty.invalidProperties"
        } catch is CancellationError {
            return
        } catch {
            stopped = "mobile.sync.stale"
        }
    }

    func apply(_ selection: Set<String>, in model: Workspace) {
        guard model.canApplySelection, stopped == nil, let review, !selection.isEmpty else { return }
        model.perform { [self] in
            do {
                try requireScope(in: model)
                try await model.recoverOperations()
                try await model.preserveExclusions()
                try requireScope(in: model)
                try await publish(review, selection: selection, in: model)
            } catch WorkspaceFileError.externalChange {
                stopped = "mobile.sync.stale"
                if model.active == scope.vault { try? await model.reload() }
            } catch {
                stopped = "mobile.native.replaceFailed"
            }
        }
    }

    private func requireScope(in model: Workspace) throws {
        try Task.checkCancellation()
        guard model.active == scope.vault, model.presented == .search,
              model.libraryRevision == scope.request.revision, model.editor?.hasConflict != true,
              model.editor?.needsSaveBeforeCreation != true else { throw WorkspaceFileError.externalChange }
    }

    private func publish(_ review: VaultReplacement, selection: Set<String>, in model: Workspace) async throws {
        guard let operations = model.operations else { throw WorkspaceFileError.externalChange }
        let result = try await submit(review, selection: selection, using: operations)
        guard model.active == scope.vault, model.operations === operations else {
            throw VaultReplacement.Failure.invalid
        }
        submitted = (result, selection)
        do {
            try await model.reflect(result)
        } catch {
            // Publication already happened. A failed readback must not invite the same edit again.
            stopped = "mobile.native.replaceFailed"
            return
        }
        finish(in: model, using: operations)
    }

    /// The transaction has already changed the files. A second tap can only
    /// read them back, even if the replacement still contains the search term.
    func refresh(in model: Workspace) {
        guard canRefresh, let operations = model.operations else { return }
        model.perform { [self] in
            guard model.active == scope.vault, model.operations === operations,
                  model.presented == .search, model.editor?.needsSaveBeforeCreation != true else { return }
            try await reconcile(in: model, using: operations)
            finish(in: model, using: operations)
        }
    }

    private func reconcile(in model: Workspace, using operations: VaultOperations) async throws {
        guard let receipt = submitted, let review else { throw VaultReplacement.Failure.invalid }
        if receipt.change != nil { return try await model.reload() }
        if let prior = model.lastOperation, prior.completedSubmission == review.id {
            submitted = (prior, receipt.paths)
            return try await model.reload()
        }
        let result = try await operations.recover()
        guard model.active == scope.vault, model.operations === operations else {
            throw WorkspaceFileError.externalChange
        }
        guard result.completedSubmission == review.id else {
            try await model.reload()
            stopped = "mobile.sync.stale"
            return
        }
        submitted = (result, receipt.paths)
        try await model.reflect(result)
    }

    /// A failed readback must not leave the old text open in a writable editor.
    func close(in model: Workspace) {
        guard let submitted, model.active == scope.vault, let editor = model.editor,
              submitted.paths.contains(editor.note.path), !editor.hasLiveInput,
              !editor.needsSaveBeforeCreation, !editor.hasConflict else { return }
        model.editor = nil
        if model.pages.last == .editor { model.pages = [.list] }
    }

    private func finish(in model: Workspace, using operations: VaultOperations) {
        guard let submitted, let result = submitted.change, let review,
              model.active == scope.vault, model.operations === operations,
              model.lastOperation?.completedSubmission == review.id,
              review.verifies(result, selected: submitted.paths, in: model.library) else {
            stopped = "mobile.sync.stale"
            return
        }
        self.submitted = nil
        stopped = nil
        model.feedback = VaultFeedback(replacements: result)
        model.state.telemetry.capture(.vaultReplaced)
        model.presented = nil
    }

    private func submit(
        _ review: VaultReplacement, selection: Set<String>, using operations: VaultOperations
    ) async throws -> VaultChange {
        do {
            return try await operations.replace(review, selected: selection)
        } catch let pending as InterruptedSubmission {
            // The journal has accepted this submission. Resolve only that record.
            guard pending.record == review.id else { throw pending }
            submitted = (nil, selection)
            let recovered = try await operations.recover()
            guard recovered.completedSubmission == pending.record else { throw pending }
            return recovered
        }
    }
}
