import Foundation

@MainActor
struct VersionRestoreRequest {
    let snapshot: LocalVersionSnapshot
    let version: LocalNoteVersion
    let store: VaultOperations
    let editor: EditorSession
    private let id = UUID()

    func apply(in model: Workspace) async throws {
        do {
            try requireSelection(in: model)
            try await model.recoverOperations()
            try await model.preserveExclusions()
            try requireSelection(in: model)
            let result = try await submit()
            guard model.operations === store, result.completedSubmission == id,
                  result.changedPaths == [snapshot.current.path] else { throw WorkspaceFileError.externalChange }
            try await model.reflect(result)
            try await store.verifyRestoredVersion(version, from: snapshot, id: id)
            guard model.operations === store, model.lastOperation?.completedSubmission == id,
                  let saved = model.library[snapshot.current.path], matches(saved, source: version.source),
                  let current = model.editor, matches(current.note, source: version.source) else {
                throw WorkspaceFileError.externalChange
            }
            model.state.telemetry.capture(.editor(.restoreVersion))
        } catch {
            await reconcile(in: model)
            throw WorkspaceFileError.externalChange
        }
    }

    private func submit() async throws -> VaultChange {
        do {
            return try await store.restoreVersion(version, from: snapshot, id: id)
        } catch let pending as InterruptedSubmission {
            guard pending.record == id else { throw pending }
            return try await store.recover()
        }
    }

    private func requireSelection(in model: Workspace) throws {
        try Task.checkCancellation()
        guard model.operations === store, model.editor === editor, editor.suspended,
              !editor.needsSaveBeforeCreation, !editor.hasConflict, !editor.failed,
              matches(editor.note, source: snapshot.current.source),
              editor.source.utf8.elementsEqual(snapshot.current.source.utf8) else {
            throw WorkspaceFileError.externalChange
        }
    }

    private func matches(_ note: Note, source: String) -> Bool {
        note.path.utf8.elementsEqual(snapshot.current.path.utf8) && note.source.utf8.elementsEqual(source.utf8)
    }

    /// An accepted write can outlive cancellation or a failed receipt. Retry only
    /// recovery and readback. Never discard an editor with unsaved input.
    private func reconcile(in model: Workspace) async {
        guard let session = cleanSession(in: model) else { return }
        do {
            try await Task {
                try await model.recoverOperations()
                guard model.operations === store else { return }
                try await model.reload()
            }.value
            if let saved = model.library[snapshot.current.path], matches(saved, source: session.source) { return }
        } catch {}
        guard cleanSession(in: model) === session else { return }
        model.editor = nil
        if model.pages.last == .editor { model.pages = [.list] }
    }

    private func cleanSession(in model: Workspace) -> EditorSession? {
        guard model.operations === store, let current = model.editor,
              current.note.path.utf8.elementsEqual(snapshot.current.path.utf8),
              !current.needsSaveBeforeCreation, !current.hasConflict, !current.failed else { return nil }
        return current
    }
}
