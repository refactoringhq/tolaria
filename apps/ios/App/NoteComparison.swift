import SwiftUI

/// A reference is a verified snapshot for the lifetime of the second, live editor.
struct NoteComparison {
    let id = UUID()
    let vault: Vault
    let reference: Note
    let columns: NavigationSplitViewVisibility

    func matches(_ library: Library) -> Bool {
        guard let indexed = library[reference.path] else { return false }
        return indexed.path.utf8.elementsEqual(reference.path.utf8)
            && indexed.source.utf8.elementsEqual(reference.source.utf8)
    }
}

struct NoteComparisonRetry {
    let target: Note
    let request: NoteComparisonRequest
}

/// The picker keeps identifiers only. The source must be read after the editor has flushed.
struct NoteComparisonRequest: Identifiable {
    let id = UUID()
    let vault: Vault
    let session: UUID
    let comparisonID: UUID?
    let path: String
    let referencePath: String
    let columns: NavigationSplitViewVisibility

    @MainActor init?(_ editor: EditorSession, in model: Workspace) {
        guard let active = model.active, model.editor === editor, !editor.suspended, !editor.hasConflict,
              !model.busy, !model.syncing, !editor.pristine || model.comparison != nil else { return nil }
        vault = active
        session = editor.id
        comparisonID = model.comparison?.id
        path = editor.note.path
        referencePath = model.comparison?.reference.path ?? path
        columns = model.comparison?.columns ?? model.columns
    }

    @MainActor func current(in model: Workspace) -> Bool {
        guard comparisonID == model.comparison?.id else { return false }
        return model.active == vault && model.editor?.id == session && model.editor?.note.path == path
            && !model.syncing && !model.listRequests.hasPendingNavigation
    }

    @MainActor func verified(in model: Workspace) async throws -> NoteComparison {
        guard current(in: model), let disk = model.disk, let expected = model.library[referencePath],
              let editor = model.editor, editor.suspended, !editor.hasConflict,
              !model.pendingRows.state(of: expected).removed else { throw CancellationError() }
        if path == referencePath {
            guard !editor.pristine, editor.source.utf8.elementsEqual(expected.source.utf8) else {
                throw WorkspaceFileError.externalChange
            }
        }
        let verified = try await verifySource(expected, on: disk, in: model)
        try Task.checkCancellation()
        guard current(in: model), model.library[referencePath]?.source.utf8.elementsEqual(verified.source.utf8) == true
        else { throw CancellationError() }
        return NoteComparison(vault: vault, reference: verified, columns: columns)
    }

    @MainActor private func verifySource(
        _ expected: Note, on disk: VaultDisk, in model: Workspace
    ) async throws -> Note {
        do {
            return try await readReference(expected, on: disk)
        } catch is CancellationError {
            throw CancellationError()
        } catch {
            // A failed read cannot leave a prior snapshot on screen. Never retire a newer comparison.
            if let comparisonID, model.comparison?.id == comparisonID { model.comparison = nil }
            throw error
        }
    }

    @MainActor private func readReference(_ expected: Note, on disk: VaultDisk) async throws -> Note {
        #if DEBUG && targetEnvironment(simulator)
        if comparisonID != nil, ProcessInfo.processInfo.environment["TOLARIA_FAIL_REFERENCE_RECHECK"] == "1" {
            throw WorkspaceFileError.externalChange
        }
        #endif
        return try await ListNoteReadback(expected).readback(on: disk)
    }
}

extension Workspace {
    // Keep references valid even while the list covers the editor.
    func validateComparison() {
        if let comparison, !comparison.matches(library) { self.comparison = nil }
    }

    func compare(with note: Note?, request: NoteComparisonRequest) {
        guard request.current(in: self), !busy else { return }
        guard let note else {
            startCreation(type: "Note", title: "", in: nil, comparing: request)
            return
        }
        guard note.path != request.path, note.path != request.referencePath else { return }
        let visit = recentSearches.begin(eligible: !note.archived)
        perform("mobile.editor.readFailed", reading: NoteReadRequest()) { [self] in
            let reference = try await request.verified(in: self)
            guard let target = library[note.path], target.source.utf8.elementsEqual(note.source.utf8),
                  !pendingRows.state(of: target).removed else { throw WorkspaceFileError.externalChange }
            try await read(target, linked: true, comparing: request)
            rememberVisit(target.path, visit: visit, linked: true)
            showComparison(reference)
        }
    }

    func showComparison(_ reference: NoteComparison) {
        guard active == reference.vault, reference.matches(library), let editor,
              editor.note.path != reference.reference.path, !listRequests.hasPendingNavigation else { return }
        comparison = reference
        if splitEditor { chooseLayout(.editor, compact: false) }
        state.telemetry.capture(.editor(.compareNotes))
    }

    func closeComparison() {
        guard let comparison, comparison.vault == active, !busy else { return }
        if columns == .detailOnly { columns = comparison.columns }
        let path = comparison.reference.path
        let trail = navigationTrail
        if let source = trail.linkedSources.last(where: { $0.location.path == path }),
           let steps = trail.distance(to: source.id, backward: true) {
            travel(backward: true, steps: steps)
        } else if let note = library[path] {
            open(note)
        } else {
            self.comparison = nil
        }
    }
}
