import SwiftUI

/// After editing ends, SwiftUI can miss Shift-Command-I.
/// Register just that chord on the window's responder chain. The editor keeps
/// Command-I for italics and the inspector keeps its own Escape action.
struct InspectorShortcut: UIViewRepresentable {
    let editor: EditorSession
    let compact: Bool

    func makeUIView(context: Context) -> InspectorKeyAnchor { InspectorKeyAnchor() }

    func updateUIView(_ view: InspectorKeyAnchor, context: Context) {
        view.editor = editor
        view.compact = compact
    }

    static func dismantleUIView(_ view: InspectorKeyAnchor, coordinator: ()) {
        view.detach()
    }
}

final class InspectorKeyAnchor: UIView {
    fileprivate static let owners = NSMapTable<UIViewController, InspectorKeyAnchor>.weakToWeakObjects()
    weak var editor: EditorSession?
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
        guard let host else { return }
        host.removeKeyCommand(shortcut)
        Self.owners.removeObject(forKey: host)
        self.host = nil
    }

    fileprivate func toggle() {
        guard window?.isKeyWindow == true, let editor, !editor.suspended, !editor.tools.editingForm else { return }
        if let sheet = host?.presentedViewController {
            guard compact, editor.inspector, sheet.presentedViewController == nil else { return }
        }
        editor.inspector.toggle()
    }
}

private extension UIViewController {
    @objc func tolariaToggleInspector(_ command: UIKeyCommand) {
        // UIKit can deliver the action to a child of the registering controller.
        guard let root = viewIfLoaded?.window?.rootViewController else { return }
        InspectorKeyAnchor.owners.object(forKey: root)?.toggle()
    }
}
