import Foundation

@MainActor
final class ListRequests {
    private struct Request {
        let admission: ListAdmission
        let perform: @MainActor (Workspace) -> Void
    }

    let preview = FolderPreview()
    private var awaitingNote = false
    private var waiting: [Request] = []
    private var navigation: (@MainActor (Workspace) -> Void)?

    var hasPendingNavigation: Bool { navigation != nil }

    func enqueue(_ notes: [Note], in model: Workspace, perform: @escaping @MainActor (Workspace) -> Void) {
        guard let id = model.active?.id else { return }
        let admission = ListAdmission(vault: id, notes: notes)
        waiting.append(Request(admission: admission, perform: perform))
    }

    func visit(selectingNote: Bool = false, _ select: @escaping @MainActor (Workspace) -> Void) {
        preview.cancel()
        awaitingNote = selectingNote
        navigation = select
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
            self?.awaitingNote = false
            model?.rememberVisit(note.path, query: query)
        }
    }

    func cancelNoteSelection() {
        guard awaitingNote else { return }
        preview.cancel()
        awaitingNote = false
        navigation = nil
    }

    func resume(in model: Workspace) {
        guard !model.busy else { return }
        guard model.editor?.failed != true else { clear(); return }
        while !waiting.isEmpty {
            let item = waiting.removeFirst()
            guard item.admission.current(in: model.active?.id, library: model.library) else {
                model.failed = "mobile.vaults.saveFailed"
                continue
            }
            item.perform(model)
            if model.busy { return }
        }
        awaitingNote = false
        let select = navigation
        navigation = nil
        select?(model)
    }

    func clear() {
        awaitingNote = false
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

    func bulkEdit(_ paths: [String], action: VaultBulkAction, completion: @escaping @MainActor () -> Void) {
        if busy {
            let notes = paths.compactMap { library[$0] }
            guard notes.count == paths.count else { failed = "mobile.vaults.saveFailed"; return }
            listRequests.enqueue(notes, in: self) { $0.bulkEdit(paths, action: action, completion: completion) }
            return
        }
        execute({ .bulk(paths: paths, action: action) }, completion: completion)
    }
}
