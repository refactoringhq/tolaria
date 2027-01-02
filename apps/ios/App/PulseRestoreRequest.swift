import Foundation
import TolariaGit

/// A confirmation binds the immutable Git object to one reviewed working
/// file. Switching vaults, changing the index or reopening a draft invalidates it.
@MainActor
struct PulseRestoreRequest {
    let vault: Vault
    private let revision: UUID
    private let store: VaultOperations
    private let git: GitPulseRestore
    private let local: PulseReplacement

    static func available(in model: Workspace, vault: Vault) -> Bool {
        guard model.active == vault, model.foreground, model.manualGit, model.state.gitModeReady,
              !model.state.saving, model.state.history.available, !model.syncing else { return false }
        return model.gitReview == nil && model.uploadReview == nil && model.review == nil &&
            model.editor?.failed != true && model.editor?.hasConflict != true &&
            model.editor?.needsSaveBeforeCreation != true && model.listRequests.writes.isEmpty
    }

    static func prepare(
        in model: Workspace, vault: Vault, file: GitPulse.File, source: String
    ) async throws -> Self {
        guard available(in: model, vault: vault), let store = model.operations,
              let current = model.library[file.path] else { throw WorkspaceFileError.externalChange }
        let revision = model.libraryRevision
        let local = try await ReaderWork.run {
            try PulseReplacement(current: current, path: file.path, source: source, root: vault.root)
        }
        let git = try await model.git.pulseRestore(at: vault.root, file: file)
        guard git.source.utf8.elementsEqual(source.utf8) else { throw GitFailure.staleReview }
        let result = Self(vault: vault, revision: revision, store: store, git: git, local: local)
        try result.requireScope(in: model)
        return result
    }

    private func requireScope(in model: Workspace) throws {
        try Task.checkCancellation()
        guard Self.available(in: model, vault: vault), model.operations === store,
              model.libraryRevision == revision, !model.syncRecord.localOnlyPaths.contains(local.path) else {
            throw WorkspaceFileError.externalChange
        }
        guard let editor = model.editor, editor.note.path == local.path else { return }
        guard editor.note.path.utf8.elementsEqual(local.path.utf8), let change = local.replacement.changes.first,
              Data(editor.source.utf8) == change.revision.before else { throw WorkspaceFileError.externalChange }
    }

    func apply(in model: Workspace) async throws {
        try requireScope(in: model)
        try await model.recoverOperations()
        try await model.preserveExclusions()
        try await model.git.validatePulseRestore(at: vault.root, review: git)
        try requireScope(in: model)
        do {
            let result = try await store.restorePulse(local) { [git, root = vault.root] in
                try git.requireCurrent(at: root)
            }
            guard model.active == vault, model.operations === store else { throw WorkspaceFileError.externalChange }
            try await model.reflect(result)
            try await store.verifyPulse(local)
            guard model.operations === store, model.lastOperation?.completedSubmission == local.replacement.id,
                  local.replacement.verifies(result, selected: [local.path], in: model.library) else {
                throw WorkspaceFileError.externalChange
            }
            if model.foreground, let editor = model.editor, editor.note.path == local.path,
               !editor.source.utf8.elementsEqual(git.source.utf8) { throw WorkspaceFileError.externalChange }
        } catch {
            await reconcile(in: model)
            throw error
        }
    }

    /// The transaction may have been accepted even when its readback failed.
    /// Recover once, never resubmit or discard unsaved input.
    private func reconcile(in model: Workspace) async {
        guard model.active == vault, model.operations === store else { return }
        do {
            try await Task {
                try await model.recoverOperations()
                guard model.operations === store else { return }
                try await model.reload()
            }.value
            if let editor = model.editor, let saved = model.library[local.path],
               editor.source.utf8.elementsEqual(saved.source.utf8) { return }
        } catch {}
        guard model.operations === store, let editor = model.editor, editor.note.path == local.path,
              !editor.needsSaveBeforeCreation, !editor.hasConflict, !editor.failed else { return }
        model.editor = nil
        if model.pages.last == .editor { model.pages = [.list] }
    }
}
