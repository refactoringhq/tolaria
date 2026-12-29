import SwiftUI

/// After editing ends, SwiftUI can miss Shift-Command-I.
/// Register just that chord on the window's responder chain. The editor keeps
/// Command-I for italics and the inspector keeps its own Escape action.
struct InspectorShortcut: UIViewRepresentable {
    @Environment(Workspace.self) private var model
    let editor: EditorSession
    let compact: Bool

    func makeUIView(context: Context) -> InspectorKeyAnchor { InspectorKeyAnchor() }

    func updateUIView(_ view: InspectorKeyAnchor, context: Context) {
        view.model = model
        view.editor = editor
        view.compact = compact
    }

    static func dismantleUIView(_ view: InspectorKeyAnchor, coordinator: ()) {
        view.detach()
    }
}

final class InspectorKeyAnchor: UIView {
    fileprivate static let owners = NSMapTable<UIViewController, InspectorKeyAnchor>.weakToWeakObjects()
    weak var model: Workspace?
    weak var editor: EditorSession? {
        didSet { if editor !== oldValue { cancelPending() } }
    }
    private var pending: Task<Void, Never>?
    var compact = false
    private weak var host: UIViewController?
    private lazy var shortcut: UIKeyCommand = {
        let key = UIKeyCommand(input: "i", modifierFlags: [.command, .shift],
                               action: #selector(UIViewController.tolariaToggleInspector(_:)))
        key.discoverabilityTitle = tr("inspector.title.properties")
        key.wantsPriorityOverSystemBehavior = true
        return key
    }()

    override func didMoveToWindow() {
        super.didMoveToWindow()
        detach()
        guard let controller = window?.rootViewController else { return }
        Self.owners.object(forKey: controller)?.detach()
        host = controller
        Self.owners.setObject(self, forKey: controller)
        controller.addKeyCommand(shortcut)
    }

    func detach() {
        cancelPending()
        guard let host else { return }
        host.removeKeyCommand(shortcut)
        Self.owners.removeObject(forKey: host)
        self.host = nil
    }

    fileprivate func toggle() {
        // A second press cancels the first even if the save has not finished yet.
        if pending != nil { cancelPending(); return }
        guard let editor, available(editor) else { return }
        guard editor.suspended else { editor.inspector.toggle(); return }
        guard let saving = model?.finishingEdit else { return }
        let wasOpen = editor.inspector
        pending = Task { [weak self, weak editor] in
            await saving.value
            guard !Task.isCancelled, let self else { return }
            self.pending = nil
            guard let editor, self.editor === editor, editor.inspector == wasOpen,
                  !saving.isCancelled, !editor.suspended, !editor.failed, self.available(editor) else { return }
            editor.inspector.toggle()
        }
    }

    private func available(_ editor: EditorSession) -> Bool {
        guard window?.isKeyWindow == true, let model, model.visibleEditor(compact: compact) === editor,
              model.presented == nil, !model.openPanels.contains(editor.id),
              !editor.tools.editingForm else { return false }
        guard let sheet = host?.presentedViewController else { return true }
        return compact && editor.inspector && sheet.presentedViewController == nil
    }

    private func cancelPending() {
        pending?.cancel()
        pending = nil
    }
}

private extension UIViewController {
    @objc func tolariaToggleInspector(_ command: UIKeyCommand) {
        // UIKit can deliver the action to a child of the registering controller.
        guard let root = viewIfLoaded?.window?.rootViewController else { return }
        InspectorKeyAnchor.owners.object(forKey: root)?.toggle()
    }
}
