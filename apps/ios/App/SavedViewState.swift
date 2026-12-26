import Foundation

struct SavedViewState {
    var layouts = KanbanLayouts()
    var selection = SavedViewSelection()
}

extension Workspace {
    var currentView: SavedView? {
        guard case .view(let key) = scope else { return nil }
        return savedView(for: key)
    }

    var board: KanbanLayout? { currentView?.board ?? viewState.layouts[scope] }

    func savedView(for key: String) -> SavedView? {
        savedViews.first { $0.path == key } ?? savedViews.first { $0.name == key }
    }

    func destination(for view: SavedView) -> CollectionScope {
        let duplicate = savedViews.contains { $0.path != view.path && $0.name == view.name }
        return .view(duplicate ? view.path : view.name)
    }

    func loadViews(_ files: [VaultFile]) {
        let old = currentView
        let updated = SavedView.read(from: files)
        let selected = viewState.selection.refresh(old, scope: scope, views: updated, change: lastOperation)
        viewState.layouts = KanbanLayouts(files)
        savedViews = updated
        if let selected {
            scope = destination(for: selected)
        } else if old != nil {
            scope = .all
        }
    }

    func editViews(
        make: @escaping @MainActor () throws -> ViewEdit,
        completion: @escaping @MainActor () -> Void = {}
    ) {
        guard !syncing else { return }
        perform("viewDialog.saveError") { [self] in
            try await applyOperation {
                let edit = try make()
                _ = try edit.applying(to: savedViews)
                return .savedView(edit)
            }
            completion()
        }
    }
}
