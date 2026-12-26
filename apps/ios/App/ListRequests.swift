import Foundation

@MainActor
final class ListRequests {
    private struct Request {
        let admission: ListAdmission
        let perform: @MainActor (Workspace) -> Void
    }

    private var waiting: [Request] = []
    private var navigation: (@MainActor (Workspace) -> Void)?

    func enqueue(_ notes: [Note], in model: Workspace, perform: @escaping @MainActor (Workspace) -> Void) {
        guard let id = model.active?.id else { return }
        let admission = ListAdmission(vault: id, notes: notes)
        waiting.append(Request(admission: admission, perform: perform))
    }

    func visit(_ select: @escaping @MainActor (Workspace) -> Void) {
        navigation = select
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
        let select = navigation
        navigation = nil
        select?(model)
    }

    func clear() {
        navigation = nil
        waiting.removeAll()
    }
}

extension Workspace {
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
