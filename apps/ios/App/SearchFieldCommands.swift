import SwiftUI

/// A navigation bar's search field owns Up and Down while typing. Register
/// commands on its responder chain without moving focus out of the field.
struct SearchFieldCommands: UIViewRepresentable {
    @Binding var selection: Int?
    let count: Int
    let cancel: () -> Void

    func makeUIView(context: Context) -> SearchCommandAnchor { SearchCommandAnchor() }

    func updateUIView(_ view: SearchCommandAnchor, context: Context) {
        view.respond = { key in
            if key == UIKeyCommand.inputEscape || key == "." {
                cancel()
            } else {
                let step = key == UIKeyCommand.inputDownArrow ? 1 : -1
                selection = PaletteEntry.step(selection, by: step, count: count)
            }
        }
    }

    static func dismantleUIView(_ view: SearchCommandAnchor, coordinator: ()) {
        view.detach()
    }
}

final class SearchCommandAnchor: UIView {
    fileprivate static let owners = NSMapTable<UIViewController, SearchCommandAnchor>.weakToWeakObjects()
    fileprivate var respond: ((String) -> Void)?
    private static let changes = [
        UITextField.textDidBeginEditingNotification, UITextField.textDidEndEditingNotification,
        UITextField.textDidChangeNotification
    ]
    private weak var host: UIViewController?
    private weak var field: UISearchTextField?
    private lazy var commands = [
        UIKeyCommand.inputUpArrow, UIKeyCommand.inputDownArrow, UIKeyCommand.inputEscape, "."
    ].map { input in
        let action = #selector(UIViewController.tolariaSearchKey(_:))
        let command = UIKeyCommand(input: input, modifierFlags: input == "." ? .command : [], action: action)
        command.wantsPriorityOverSystemBehavior = true
        return command
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        detach()
        guard window != nil else { return }
        for name in Self.changes {
            NotificationCenter.default.addObserver(self, selector: #selector(changed(_:)), name: name, object: nil)
        }
        if let window, let current = searchField(in: window) { attach(to: current) }
    }

    @objc private func changed(_ note: Notification) {
        guard let current = note.object as? UISearchTextField, current.window === window else { return }
        if note.name == UITextField.textDidEndEditingNotification {
            if current === field { uninstall() }
        } else {
            attach(to: current)
        }
    }

    private func attach(to current: UISearchTextField) {
        guard current.isFirstResponder, current.markedTextRange == nil,
              let controller = controller(for: current) else { return uninstall() }
        guard let container = controller.viewIfLoaded, isDescendant(of: container) else { return }
        guard field !== current || host !== controller else { return }
        uninstall()
        Self.owners.object(forKey: controller)?.uninstall()
        Self.owners.setObject(self, forKey: controller)
        host = controller
        field = current
        commands.forEach(controller.addKeyCommand)
    }

    private func searchField(in view: UIView) -> UISearchTextField? {
        if let field = view as? UISearchTextField, field.isFirstResponder { return field }
        for child in view.subviews {
            if let match = searchField(in: child) { return match }
        }
        return nil
    }

    private func controller(for field: UISearchTextField) -> UIViewController? {
        var next = field.next
        while let responder = next {
            if let controller = responder as? UIViewController { return controller }
            next = responder.next
        }
        return nil
    }

    fileprivate func invoke(_ command: UIKeyCommand) {
        guard let input = command.input, window?.isKeyWindow == true, field?.isFirstResponder == true,
              field?.markedTextRange == nil else { return }
        respond?(input)
    }

    fileprivate func detach() {
        for name in Self.changes {
            NotificationCenter.default.removeObserver(self, name: name, object: nil)
        }
        uninstall()
    }

    private func uninstall() {
        guard let host else { return }
        commands.forEach(host.removeKeyCommand)
        if Self.owners.object(forKey: host) === self { Self.owners.removeObject(forKey: host) }
        self.host = nil
        field = nil
    }
}

private extension UIViewController {
    @objc func tolariaSearchKey(_ command: UIKeyCommand) {
        SearchCommandAnchor.owners.object(forKey: self)?.invoke(command)
    }
}
