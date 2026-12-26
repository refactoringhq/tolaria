import Foundation

@MainActor
final class ListRequests {
    private typealias Request = @MainActor (Workspace) -> Void

    let preview = FolderPreview()
    private enum Destination: Equatable { case note, collection, pane(TabletLayout.Stage) }
    private var waiting: [Request] = []
    private var navigation: (target: Destination, select: Request)?

    var hasPendingNavigation: Bool { navigation != nil }
    var returningToEditor: Bool { navigation?.target == .pane(.editor) }
    var hasPendingDestination: Bool {
        guard let target = navigation?.target else { return false }
        return target == .note || target == .collection
    }

    func enqueue(_ notes: [Note], in model: Workspace, perform: @escaping @MainActor (Workspace) -> Void) {
        guard let id = model.active?.id else { return }
        let admission = ListAdmission(vault: id, notes: notes)
        waiting.append { workspace in
            guard admission.current(in: workspace.active?.id, library: workspace.library) else {
                workspace.failed = "mobile.vaults.saveFailed"
                return
            }
            perform(workspace)
        }
    }

    /// The edit revalidates the original notes after recovery. An accepted
    /// operation may already have moved or removed some of those paths.
    func enqueue(_ write: ListWrite, retrying: Bool) {
        waiting.append { $0.schedule(write, retrying: retrying) }
    }

    func visit(selectingNote: Bool = false, _ select: @escaping @MainActor (Workspace) -> Void) {
        preview.cancel()
        navigation = (selectingNote ? .note : .collection, select)
    }

    func visitPane(_ stage: TabletLayout.Stage, _ select: @escaping @MainActor (Workspace) -> Void) {
        preview.cancel()
        navigation = (.pane(stage), select)
    }

    func open(_ note: Note, query: String, in model: Workspace) {
        let vault = model.active?.id
        visit(selectingNote: true) { workspace in
            guard workspace.active?.id == vault, let current = workspace.library[note.path] else { return }
            workspace.open(current, query: query)
        }
        guard waiting.isEmpty else { return }
        preview.open(note, in: model) { [weak self, weak model] in
            self?.navigation = nil
            model?.rememberVisit(note.path, query: query)
        }
    }

    func cancelNoteSelection() {
        guard let navigation, navigation.target != .collection else { return }
        preview.cancel()
        self.navigation = nil
    }

    func resume(in model: Workspace) {
        guard !model.busy else { return }
        guard model.editor?.failed != true else { clear(); return }
        while !waiting.isEmpty {
            let item = waiting.removeFirst()
            item(model)
            if model.busy { return }
        }
        let select = navigation?.select
        navigation = nil
        select?(model)
    }

    func clear() {
        preview.finish()
        navigation = nil
        waiting.removeAll()
    }
}

extension Workspace {
    func rememberVisit(_ path: String, query: String) {
        recents.remember(query: query, path: path)
        history.visit(Location(scope: scope, path: path, archived: showArchived))
    }
}
