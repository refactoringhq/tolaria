import Foundation

/// Keeps the completion (e.g. leaving selection mode) attached to the original
/// action. It runs only after a successful refresh of the affected workspace.
@MainActor
struct ListWrite {
    var edit: ListEdit
    var preview: ListEdit?
    var filing: InboxFiling?
    var accepted: UUID?
    var stale = false
    var completion: @MainActor () -> Void = {}

    func finish(in workspace: Workspace, notice: VaultFeedback?) async {
        workspace.feedback = notice
        switch edit {
        case .delete: workspace.state.telemetry.capture(.noteDeleted)
        case .moveNotes: workspace.state.telemetry.capture(.selectionMoved)
        case .flag(let flag):
            workspace.listRequests.writes.advance(after: edit, in: workspace)
            if let filing { await workspace.followOrganization(flag, filing: filing) }
        case .bulk, .reorder: workspace.listRequests.writes.advance(after: edit, in: workspace)
        case .move: break
        }
        completion()
    }

    func verifyDismissal(_ change: VaultChange, library: Library) throws {
        switch edit {
        case .reorder(let move): _ = try move.verifiedChanges(change, library: library)
        case .moveNotes(let move): _ = try move.recovered(change, library: library)
        default: break
        }
    }

    func retry(after error: Error) throws -> Self {
        if let interrupted = error as? InterruptedSubmission {
            var pending = self
            pending.accepted = interrupted.record
            return pending
        }
        switch error {
        case is CancellationError, is NotePropertyError, WorkspaceFileError.invalidPath,
             WorkspaceFileError.reservedPath, WorkspaceFileError.symbolicLink,
             CocoaError.fileWriteFileExists, WorkspaceTextRecoveryError.invalidRecord:
            throw error
        default: return self
        }
    }
}

extension Workspace {
    func moveFavorite(_ path: String, by offset: Int, in rows: [Note]) {
        guard let vault = active?.id else { return }
        var originals = rows
        if let editor, let index = rows.firstIndex(where: { $0.path == editor.note.path }) {
            guard editor.represents(rows[index]) else {
                failed = "mobile.sync.stale"
                return
            }
            guard editor.finishComposition() else { return }
            originals[index] = editor.currentNote()
        }
        let move = FavoriteMove(vault: vault, notes: originals, path: path, offset: offset)
        schedule(ListWrite(edit: .reorder(move)))
    }

    func remove(_ request: ListAdmission, completion: @escaping @MainActor () -> Void = {}) {
        schedule(ListWrite(edit: .delete(request), completion: completion))
    }

    func relocateNote(_ path: String, to destination: String, completion: @escaping @MainActor () -> Void) {
        guard let vault = active?.id else { return }
        perform { [self] in
            guard let note = library[path] else {
                failed = "mobile.sync.stale"
                return
            }
            let move = NoteMove(vault: vault, note: note, destination: destination)
            try await apply(ListWrite(edit: .move(move), completion: completion))
        }
    }

    func retryWrite(_ write: ListWrite) {
        guard !write.stale else { return }
        failed = nil
        schedule(write, retrying: true)
    }

    func schedule(_ write: ListWrite, retrying: Bool = false) {
        guard active?.id == write.edit.target.vault else { return }
        listRequests.writes.submit(write, retrying: retrying, in: self)
    }
}
