import SwiftUI

extension Workspace {
    func editorRefresh(for editor: EditorSession) -> EditorPullToSync.Action? {
        guard remoteVault, !editor.reading else { return nil }
        return { [weak self, weak editor] in
            guard let self, let editor, !editor.reading else { return }
            await refreshWorkspace(editor: editor)
        }
    }

    func refreshWorkspace(editor source: EditorSession?) async {
        guard remoteVault, !busy, !syncing else { return }
        if let source {
            guard editor === source, !source.focused, !source.suspended else { return }
        }
        synchronize()
        await operation?.value
    }
}

extension View {
    @MainActor @ViewBuilder
    func pullToSync(_ workspace: Workspace, editor: EditorSession? = nil) -> some View {
        if workspace.remoteVault {
            refreshable { await workspace.refreshWorkspace(editor: editor) }
        } else {
            self
        }
    }
}

/// UITextView already owns the scroll and selection recognizers. A native
/// refresh control shares that scroll view and only runs outside text input.
@MainActor
final class EditorPullToSync {
    typealias Action = @MainActor () async -> Void

    private weak var view: UITextView?
    private var action: Action?
    private var running = false
    private lazy var control: UIRefreshControl = {
        let control = UIRefreshControl()
        control.addTarget(self, action: #selector(start), for: .valueChanged)
        return control
    }()

    func update(_ view: UITextView, action: Action?) {
        self.view = view
        self.action = action
        guard !running else { return }
        let refresh = action != nil && idle(view) ? control : nil
        if view.refreshControl !== refresh { view.refreshControl = refresh }
    }

    private func idle(_ view: UITextView) -> Bool {
        EditorInput.idle(focused: view.isFirstResponder, marked: view.markedTextRange != nil,
                         selection: view.selectedRange)
    }

    @objc private func start() {
        guard !running else { return }
        guard let view, idle(view), let action else { control.endRefreshing(); return }
        running = true
        Task {
            await action()
            control.endRefreshing()
            running = false
            update(view, action: self.action)
        }
    }
}
