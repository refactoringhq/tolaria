import SwiftUI

extension Workspace {
    var browsingTrash: Bool { pages.first == .trash }

    var trashedNote: TrashItem? {
        guard case .trashed(let item) = pages.last else { return nil }
        return item
    }

    func showTrash() {
        guard !browsingTrash, let vault = active?.id else { return }
        guard !busy else {
            listRequests.visit { workspace in
                if workspace.active?.id == vault { workspace.showTrash() }
            }
            return
        }
        perform { [self] in
            guard active?.id == vault else { return }
            try await discardPristine()
            try await recoverOperations()
            if let editor { history.remember(editor.visitPosition, for: editor.note.path) }
            editor = nil
            feedback = nil
            presented = nil
            revealCollection(scope, archived: showArchived)
            withAnimation { pages = [.trash] }
        }
    }

    func openTrashPreview(_ item: TrashItem) {
        guard browsingTrash, !busy else { return }
        withAnimation { pages = [.trash, .trashed(item)] }
    }

    func updateTrash(_ item: TrashItem, restoring destination: String? = nil) {
        guard browsingTrash, let operations, !busy, !syncing else { return }
        let error = destination == nil ? "mobile.native.error" : "mobile.native.trashRestoreError"
        perform(error) { [self] in
            guard self.operations === operations else { return }
            if try await recoverOperations() != nil { throw WorkspaceFileError.externalChange }
            try await preserveExclusions()
            let result = try await applyTrashChange(item, destination: destination, on: operations)
            try await reflect(result)
            guard !result.resumedAction else { throw WorkspaceFileError.externalChange }
            if trashedNote == item { withAnimation { pages = [.trash] } }
            state.telemetry.capture(destination == nil ? .trashPurged : .trashRestored)
        }
    }

    private func applyTrashChange(
        _ item: TrashItem, destination: String?, on operations: VaultOperations
    ) async throws -> VaultChange {
        if let destination { return try await operations.restoreTrash(item, to: destination) }
        return try await operations.purgeTrash(item)
    }
}

struct LibraryPane: View {
    @Environment(Workspace.self) private var model
    let tablet: Bool

    var body: some View {
        if model.browsingTrash {
            TrashList(tablet: tablet)
        } else {
            NoteList(tablet: tablet)
        }
    }
}

struct TrashDestinationRow: View {
    @Environment(Workspace.self) private var model
    @State private var count = 0
    let tablet: Bool

    var body: some View {
        Button { model.showTrash() } label: {
            SidebarRowLabel(title: tr("mobile.native.trash"), count: count,
                            selected: model.browsingTrash, split: tablet) {
                PhosphorMark("trash", size: 21).foregroundStyle(.secondary)
            }
        }
        .accessibilityIdentifier("sidebar.Trash")
        .accessibilityAddTraits(model.browsingTrash ? .isSelected : [])
        .task(id: model.lastOperation?.trashRevision) {
            guard let store = model.operations else { return }
            let total = try? await store.trashItems().count
            guard !Task.isCancelled, store === model.operations, let total else { return }
            count = total
        }
    }
}
