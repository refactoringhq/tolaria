import Combine
import SwiftUI

/// The search field also belongs to the board and neighborhood views.
/// Keep visibility observation separate from regrouping the list's notes.
struct ListSearchVisibility: ViewModifier {
    @Environment(\.tabletListVisible) private var visible
    @Binding var searching: Bool

    func body(content: Content) -> some View {
        content.onChange(of: visible) {
            if !visible && searching { searching = false }
        }
    }
}

/// Own no focus. Remove the shortcuts entirely when another input needs the
/// arrows, including the native search field and fields in the inspector.
struct NoteListArrows<Content: View>: View {
    @Environment(Workspace.self) private var model
    @Environment(\.isSearching) private var searching
    @Environment(\.tabletListMoving) private var moving
    @Environment(\.tabletListVisible) private var visible
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    @Environment(\.accessibilitySwitchControlEnabled) private var switchControl
    @State private var cursor = ListArrowCursor()
    @State private var typing: ObjectIdentifier?
    @State private var reveal: String?
    @State private var pendingRow: String?
    @State private var selectionAnchor: UnitPoint?
    let enabled: Bool
    @Binding var window: LibraryWindow
    @Binding var mode: EditMode
    @Binding var selection: Set<String>
    let paths: () -> [String]
    let content: Content

    var body: some View {
        ScrollViewReader { reader in
            content
                .background {
                    // Update registration immediately. An outgoing animated view can
                    // otherwise keep the old move closure until the transition ends.
                    ListKeyCommands(move: available ? move : nil)
                        .allowsHitTesting(false)
                        .accessibilityHidden(true)
                }
                .onChange(of: model.tabletReveal, initial: true) {
                    if let path = model.tabletReveal {
                        pendingRow = path
                        model.tabletReveal = nil
                    }
                }
                .onChange(of: model.selected) { previous, current in
                    guard model.tabletList?.sortByTitle == true, current?.path == previous?.path else { return }
                    if previous?.title != current?.title { pendingRow = current?.path }
                }
                .onChange(of: pendingRow) { revealSelection() }
                .onChange(of: reveal) {
                    if let reveal { reader.scrollTo(reveal, anchor: selectionAnchor) }
                    selectionAnchor = nil
                    reveal = nil
                }
                .onChange(of: mode.isEditing) { if !mode.isEditing { cursor = ListArrowCursor() } }
                .onReceive(editingBegan) { notification in
                    typing = (notification.object as? UIView).map(ObjectIdentifier.init)
                }
                .onReceive(editingEnded) { notification in
                    if let input = notification.object as? UIView, typing == ObjectIdentifier(input) { typing = nil }
                }
        }
    }

    /// Wait for a collection or filter reset before extending the lazy list.
    /// The reader scrolls on the next update, once the row exists.
    private func revealSelection() {
        defer { pendingRow = nil }
        guard let path = pendingRow, path == model.selected?.path, !mode.isEditing else { return }
        guard let index = paths().firstIndex(of: path) else { return }
        let step = ListArrowCursor.Step(path: path, index: index, selection: nil)
        step.reveal(in: &window)
        selectionAnchor = model.tabletList?.sortByTitle == true ? .center : nil
        reveal = path
    }

    private var editingBegan: some Publisher<Notification, Never> {
        NotificationCenter.default.publisher(for: UITextField.textDidBeginEditingNotification)
            .merge(with: NotificationCenter.default.publisher(for: UITextView.textDidBeginEditingNotification))
    }

    private var editingEnded: some Publisher<Notification, Never> {
        NotificationCenter.default.publisher(for: UITextField.textDidEndEditingNotification)
            .merge(with: NotificationCenter.default.publisher(for: UITextView.textDidEndEditingNotification))
    }

    private var available: Bool {
        guard enabled, visible, !moving, !searching, typing == nil else { return false }
        return !voiceOver && !switchControl && !occupied && !editing
    }

    private var occupied: Bool {
        model.busy || model.presented != nil || model.fileAction != nil
            || model.linkedAsset != nil || model.failed != nil
    }

    private var editing: Bool {
        guard let editor = model.editor else { return false }
        if editor.focused || editor.inspector || editor.tools.searching || editor.tools.showingOutline { return true }
        return editor.choosingIcon || editor.export != nil || editor.deleting
    }

    private func move(_ direction: ListArrowCursor.Direction, extending: Bool) {
        guard available else { return }
        let marked = mode.isEditing ? selection : nil
        guard let step = cursor.move(direction, in: paths(), current: model.selected?.path,
                                     selected: marked, extending: extending) else { return }
        step.reveal(in: &window)
        reveal = step.path
        if let updated = step.selection {
            mode = .active
            selection = updated
        } else if let note = model.library[step.path], note.path != model.selected?.path {
            model.open(note)
        }
    }
}

/// Register on the existing responder chain. A background view must never
/// take first responder from a text field or intercept the list's gestures.
private struct ListKeyCommands: UIViewRepresentable {
    let move: ((ListArrowCursor.Direction, Bool) -> Void)?

    func makeUIView(context: Context) -> ListKeyAnchor { ListKeyAnchor() }

    func updateUIView(_ view: ListKeyAnchor, context: Context) {
        view.move = move
        view.install()
    }

    static func dismantleUIView(_ view: ListKeyAnchor, coordinator: ()) {
        view.uninstall()
    }
}

private final class ListKeyAnchor: UIView {
    static let anchors = NSMapTable<UIWindow, ListKeyAnchor>.weakToWeakObjects()
    var move: ((ListArrowCursor.Direction, Bool) -> Void)?
    private weak var host: UIViewController?
    private lazy var commands = [UIKeyCommand.inputUpArrow, UIKeyCommand.inputDownArrow].flatMap { arrow in
        [UIKeyModifierFlags(), .shift].map { modifiers in
            let action = #selector(UIViewController.tolariaListArrow(_:))
            let command = UIKeyCommand(input: arrow, modifierFlags: modifiers, action: action)
            command.wantsPriorityOverSystemBehavior = true
            return command
        }
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        install()
    }

    func install() {
        guard move != nil, let window, let root = window.rootViewController else { return uninstall() }
        guard host !== root else { return }
        uninstall()
        Self.anchors.object(forKey: window)?.uninstall()
        Self.anchors.setObject(self, forKey: window)
        host = root
        commands.forEach(root.addKeyCommand)
    }

    func uninstall() {
        guard let host else { return }
        commands.forEach(host.removeKeyCommand)
        if let window = host.viewIfLoaded?.window, Self.anchors.object(forKey: window) === self {
            Self.anchors.removeObject(forKey: window)
        }
        self.host = nil
    }

    func invoke(_ command: UIKeyCommand) {
        guard let window, window.isKeyWindow, host?.presentedViewController == nil,
              !containsInput(window) else { return }
        let direction: ListArrowCursor.Direction = command.input == UIKeyCommand.inputUpArrow ? .previous : .next
        move?(direction, command.modifierFlags.contains(.shift))
    }

    private func containsInput(_ view: UIView) -> Bool {
        if view.isFirstResponder && view is UIKeyInput { return true }
        return view.subviews.contains(where: containsInput)
    }
}

private extension UIViewController {
    @objc func tolariaListArrow(_ command: UIKeyCommand) {
        guard let window = viewIfLoaded?.window else { return }
        ListKeyAnchor.anchors.object(forKey: window)?.invoke(command)
    }
}
