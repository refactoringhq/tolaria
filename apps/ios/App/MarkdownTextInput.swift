import UIKit

/// Keep the same TextKit session while the reader covers it. Hide the entire subtree,
/// including the text view itself, from accessibility while only the reader is interactive.
final class NoteInputContainer: UIView {
    let input: MarkdownTextInput

    init(input: MarkdownTextInput) {
        self.input = input
        super.init(frame: CGRect(origin: .zero, size: input.bounds.size))
        input.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    }

    required init?(coder: NSCoder) { nil }

    func displayInput(_ visible: Bool) {
        if visible, input.superview == nil {
            input.frame = bounds
            addSubview(input)
        } else if !visible, input.superview === self {
            input.removeFromSuperview()
        }
    }
}

final class MarkdownTextInput: UITextView {
    let decorations = EditorDecorations()
    let pictures = EditorPictures()
    let formulas = EditorFormulas()
    let sections = EditorSections()
    var onCompositionEnd: (() -> Void)?
    var onWindow: (() -> Void)?
    var onShortcut: ((MarkdownTool) -> Void)?
    var onListTab: ((Bool) -> Bool)?
    var onTask: ((MarkdownTaskMarker) -> Void)?
    var taskBaselineAdjustment: CGFloat = 0
    var taskMarkers: [MarkdownTaskMarker] = [] {
        didSet { setNeedsLayout() }
    }

    private var viewport = EditorViewport()
    private var layingOutText = false
    private var buttons: [Int: TaskButton] = [:]
    private var tools: MarkdownAccessory? { inputAccessoryView as? MarkdownAccessory }

    func clipboardText() -> String? {
        #if DEBUG && targetEnvironment(simulator)
        if let fixture = ProcessInfo.processInfo.environment["TOLARIA_TEST_PASTE"] {
            let board = UIPasteboard.withUniqueName()
            defer { UIPasteboard.remove(withName: board.name) }
            board.items = [["public.utf8-plain-text": fixture, "public.rtf": Data("{\\rtf1\\b Rich}".utf8)]]
            return board.string
        }
        #endif
        return UIPasteboard.general.string
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        if window == nil {
            formulas.cancel()
            tools?.closeBlocks()
        }
        if window != nil {
            DispatchQueue.main.async { [weak self] in self?.onWindow?() }
        }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        guard window != nil, !layingOutText else { return }
        layingOutText = true
        defer { layingOutText = false }
        viewport.layout(in: self)
        tools?.blockPanel?.place(in: self)
        guard sections.needsLayout || pictures.needsLayout || decorations.needsLayout ||
                formulas.needsLayout || !taskMarkers.isEmpty || !buttons.isEmpty else { return }
        let visible = visibleOffsets()
        pictures.layout(in: self, visible: visible)
        formulas.layout(in: self, visible: visible)
        decorations.layout(in: self, visible: visible)
        placeTasks(in: visible)
        sections.layout(in: self, visible: visible)
    }

    private func placeTasks(in visible: ClosedRange<Int>) {
        var placed: [Int: TaskButton] = [:]
        for marker in taskMarkers where visible.contains(marker.range.location) {
            guard !sections.contains(marker.range.location), let range = textRange(for: marker.range) else { continue }
            let prefix = firstRect(for: range)
            guard !prefix.isEmpty, prefix.intersects(bounds) else { continue }
            let button = button(for: marker)
            let frame = marker.buttonFrame(over: prefix).offsetBy(dx: 0, dy: taskBaselineAdjustment)
            if button.frame != frame { button.frame = frame }
            button.isEnabled = isEditable
            placed[marker.range.location] = button
        }
        buttons.values.forEach { $0.removeFromSuperview() }
        buttons = placed
    }

    private func visibleOffsets() -> ClosedRange<Int> {
        let margin = pictures.needsLayout ? EditorPictureRow.height + 60 : MarkdownTaskMarker.targetSize
        let first = closestPosition(to: CGPoint(x: 0, y: bounds.minY - margin))
        let last = closestPosition(to: CGPoint(x: bounds.maxX, y: bounds.maxY + margin))
        let start = offset(from: beginningOfDocument, to: first ?? beginningOfDocument)
        let end = offset(from: beginningOfDocument, to: last ?? endOfDocument)
        return min(start, end)...max(start, end)
    }

    private func button(for marker: MarkdownTaskMarker) -> TaskButton {
        if let button = buttons.removeValue(forKey: marker.range.location) {
            button.update(marker)
            return button
        }
        let button = TaskButton(marker: marker)
        button.addAction(UIAction { [weak self, weak button] _ in
            if let button { self?.onTask?(button.marker) }
        }, for: .touchUpInside)
        addSubview(button)
        return button
    }

    // Let UIKit start the keyboard session at the tapped text. Moving the
    // caret after focus asks the keyboard to load the previous context first.
    @discardableResult
    func beginEditing(at selection: NSRange) -> Bool {
        guard isEditable, markedTextRange == nil, window != nil else { return false }
        let previous = selectedRange
        if previous != selection { selectedRange = selection }
        guard isFirstResponder || becomeFirstResponder() else {
            selectedRange = previous
            return false
        }
        return true
    }

    func textRange(for range: NSRange) -> UITextRange? {
        guard let start = position(from: beginningOfDocument, offset: range.location),
              let end = position(from: start, offset: range.length) else { return nil }
        return textRange(from: start, to: end)
    }

    override func unmarkText() {
        let composing = markedTextRange != nil
        super.unmarkText()
        if composing { onCompositionEnd?() }
    }

    // A visible picker can change its commands without changing first responder.
    func setNeedsUpdateOfKeyCommands() {
        if isFirstResponder { UIMenuSystem.main.setNeedsRebuild() }
    }

    // A global Tab key command would also take focus navigation away from the system.
    override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
        if presses.count == 1, let key = presses.first?.key, key.keyCode == .keyboardTab,
           acceptsListTab(key.modifierFlags.subtracting(.alphaShift)) { return }
        super.pressesBegan(presses, with: event)
    }

    private func acceptsListTab(_ flags: UIKeyModifierFlags) -> Bool {
        guard flags.isEmpty || flags == .shift, isFirstResponder, isEditable, markedTextRange == nil,
              !UIAccessibility.isVoiceOverRunning, !UIAccessibility.isSwitchControlRunning else { return false }
        return onListTab?(flags == .shift) == true
    }

    override var keyCommands: [UIKeyCommand]? {
        guard isEditable, markedTextRange == nil else { return nil }
        var keys = ["b", "i"].map {
            UIKeyCommand(input: $0, modifierFlags: .command, action: #selector(format(_:)))
        }
        if let tools, tools.hasSuggestions { keys += pickerKeys(tools.blockPanel) }
        keys.forEach { $0.wantsPriorityOverSystemBehavior = true }
        return keys
    }

    private func pickerKeys(_ panel: EditorBlockPicker?) -> [UIKeyCommand] {
        let dismiss = UIKeyCommand(input: UIKeyCommand.inputEscape, modifierFlags: [], action: #selector(pick(_:)))
        guard panel?.hasSelection != false else { return [dismiss] }
        var keys = [UIKeyCommand.inputUpArrow, UIKeyCommand.inputDownArrow, "\r", "\t"].map {
            UIKeyCommand(input: $0, modifierFlags: [], action: #selector(pick(_:)))
        }
        if panel != nil {
            keys.append(UIKeyCommand(input: "\t", modifierFlags: .shift, action: #selector(pick(_:))))
        }
        return keys + [dismiss]
    }

    @objc private func format(_ sender: UIKeyCommand) {
        let actions: [String: MarkdownAction] = ["b": .bold, "i": .italic]
        if let action = actions[sender.input ?? ""] { onShortcut?(.apply(action)) }
    }

    @objc private func pick(_ sender: UIKeyCommand) {
        guard markedTextRange == nil, let key = sender.input else { return }
        tools?.selectSuggestion(key, backwards: sender.modifierFlags.contains(.shift))
    }
}

/// Both text systems use the same template, with a transparent Phosphor tick over the accent.
@MainActor
enum TaskMark {
    static let open = icon(checked: false)
    static let complete = icon(checked: true)

    private static func icon(checked: Bool) -> UIImage {
        let bounds = CGRect(x: 0, y: 0, width: 24, height: 24)
        let glyph = Phosphor.glyph(checked ? "check" : "circle") as NSString
        let size: CGFloat = checked ? 16 : 24
        let font = UIFont(name: "Phosphor", size: size) ?? UIFont.systemFont(ofSize: size)
        let attributes: [NSAttributedString.Key: Any] = [
            .font: font, .foregroundColor: UIColor.black, .strokeWidth: checked ? -5 : 0
        ]
        let extent = glyph.size(withAttributes: attributes)
        let origin = CGPoint(x: bounds.midX - extent.width / 2, y: bounds.midY - extent.height / 2)
        return UIGraphicsImageRenderer(bounds: bounds).image { renderer in
            if checked {
                renderer.cgContext.fillEllipse(in: bounds.insetBy(dx: 2, dy: 2))
                renderer.cgContext.setBlendMode(.destinationOut)
            }
            glyph.draw(at: origin, withAttributes: attributes)
        }.withRenderingMode(.alwaysTemplate)
    }
}

private final class TaskButton: UIButton {
    private(set) var marker: MarkdownTaskMarker

    init(marker: MarkdownTaskMarker) {
        self.marker = marker
        super.init(frame: .zero)
        accessibilityIdentifier = "note.task.\(marker.range.location)"
        display()
    }

    required init?(coder: NSCoder) { nil }

    func update(_ next: MarkdownTaskMarker) {
        guard marker != next else { return }
        let animate = marker.checked != next.checked && marker.label == next.label
        marker = next
        guard animate, !UIAccessibility.isReduceMotionEnabled else { return display() }
        UIView.transition(with: self, duration: 0.16,
                          options: [.transitionCrossDissolve, .beginFromCurrentState, .allowUserInteraction]) {
            self.display()
        }
    }

    private func display() {
        setImage(marker.checked ? TaskMark.complete : TaskMark.open, for: .normal)
        tintColor = .systemBlue
        isSelected = marker.checked
        accessibilityLabel = marker.label.isEmpty ? MarkdownAction.taskList.label : marker.label
    }
}
