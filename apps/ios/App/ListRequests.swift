import Foundation
import Observation

@MainActor @Observable
final class ListRequests {
    private typealias Request = @MainActor (Workspace) -> Void

    // A compact navigation stack removes the list while its editor is visible.
    @ObservationIgnored var listOrder = TabletListSelection(query: "", sortByTitle: false)
    let preview = FolderPreview()
    private enum Destination: Equatable { case note, collection, creation(UUID), pane(TabletLayout.Stage) }
    let writes = ListWriteQueue()
    private var navigation: (target: Destination, select: Request)?

    var hasPendingNavigation: Bool { navigation != nil }
    var returningToEditor: Bool { navigation?.target == .pane(.editor) }
    var hasPendingDestination: Bool {
        guard let target = navigation?.target else { return false }
        return target == .note || target == .collection || pendingCreation != nil
    }

    var pendingCreation: UUID? {
        guard case .creation(let id) = navigation?.target else { return nil }
        return id
    }

    func queueCreation(_ create: @escaping @MainActor (Workspace) -> Void) {
        preview.cancel()
        navigation = (.creation(UUID()), create)
    }

    func cancelCreation(_ id: UUID) {
        if pendingCreation == id { navigation = nil }
    }

    func visit(selectingNote: Bool = false, _ select: @escaping @MainActor (Workspace) -> Void) {
        preview.cancel()
        navigation = (selectingNote ? .note : .collection, select)
    }

    func visitPane(_ stage: TabletLayout.Stage, _ select: @escaping @MainActor (Workspace) -> Void) {
        preview.cancel()
        navigation = (.pane(stage), select)
    }

    func open(_ note: Note, visit selection: QuickFindVisit, in model: Workspace, linked: Bool = false) {
        let vault = model.active?.id
        let move = model.automaticNames.moving
        visit(selectingNote: true) { workspace in
            guard workspace.active?.id == vault else { return }
            let destination = move?.publishedPath(for: note, in: workspace)
            guard let current = workspace.library[destination ?? note.path] else { return }
            workspace.open(current, visit: selection, linked: linked)
        }
        guard writes.isEmpty, !linked else { return }
        preview.open(note, in: model) { [weak self, weak model] in
            self?.navigation = nil
            model?.rememberVisit(note.path, visit: selection)
        }
    }

    func cancelNoteSelection() {
        guard let navigation, navigation.target != .collection else { return }
        preview.cancel()
        self.navigation = nil
    }

    func resume(in model: Workspace) {
        // Don't start another write after background expiry or let a later
        // retry revive a request that was waiting on a failed write.
        let writeFailed = model.failed != nil || model.failedWrite != nil
        if pendingCreation != nil, Task.isCancelled || writeFailed {
            navigation = nil
        }
        guard !model.busy else { return }
        guard model.editor?.failed != true else { clear(); return }
        writes.resume(in: model)
        guard !model.busy, writes.isEmpty else { return }
        let select = navigation?.select
        navigation = nil
        select?(model)
    }

    func clear() {
        preview.finish()
        navigation = nil
        writes.clear()
    }
}

private extension NoteMove {
    @MainActor func publishedPath(for original: Note, in workspace: Workspace) -> String? {
        guard note.path == original.path, note.source.utf8.elementsEqual(original.source.utf8),
              let receipt = workspace.lastOperation, (try? recovered(receipt, library: workspace.library)) != nil
        else { return nil }
        return destination
    }
}

extension Workspace {
    func rememberVisit(_ path: String, visit: QuickFindVisit, linked: Bool = false) {
        recentSearches.finish(visit, path: library[path]?.archived == false ? path : nil)
        history.visit(Location(scope: scope, path: path, archived: showArchived), linked: linked)
    }
}
