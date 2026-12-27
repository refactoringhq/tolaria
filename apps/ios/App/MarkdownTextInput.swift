import UIKit

final class MarkdownTextInput: UITextView {
    let pictures = EditorPictures()
    let sections = EditorSections()
    var onCompositionEnd: (() -> Void)?
    var onWindow: (() -> Void)?
    var onShortcut: ((MarkdownTool) -> Void)?
    var onTask: ((MarkdownTaskMarker) -> Void)?
    var taskMarkers: [MarkdownTaskMarker] = [] {
        didSet { setNeedsLayout() }
    }

    private var viewport = EditorViewport()
    private var layingOutText = false
    private var buttons: [Int: TaskButton] = [:]
    private var tools: MarkdownAccessory? { inputAccessoryView as? MarkdownAccessory }

    override func didMoveToWindow() {
        super.didMoveToWindow()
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
        guard sections.needsLayout || pictures.needsLayout || !taskMarkers.isEmpty || !buttons.isEmpty else { return }
        let visible = visibleOffsets()
        pictures.layout(in: self, visible: visible)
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
            let frame = marker.buttonFrame(over: prefix)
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
            if button.marker == marker { return button }
            button.removeFromSuperview()
        }
        let button = TaskButton(marker: marker)
        button.addAction(UIAction { [weak self] _ in self?.onTask?(marker) }, for: .touchUpInside)
        addSubview(button)
        return button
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

    override var keyCommands: [UIKeyCommand]? {
        guard isEditable, markedTextRange == nil else { return nil }
        var keys = ["b", "i"].map {
            UIKeyCommand(input: $0, modifierFlags: .command, action: #selector(format(_:)))
        }
        if tools?.hasSuggestions == true {
            let navigation = [UIKeyCommand.inputUpArrow, UIKeyCommand.inputDownArrow, UIKeyCommand.inputEscape]
            keys += (navigation + ["\r", "\t"]).map {
                UIKeyCommand(input: $0, modifierFlags: [], action: #selector(pick(_:)))
            }
        }
        keys.forEach { $0.wantsPriorityOverSystemBehavior = true }
        return keys
    }

    @objc private func format(_ sender: UIKeyCommand) {
        let actions: [String: MarkdownAction] = ["b": .bold, "i": .italic]
        if let action = actions[sender.input ?? ""] { onShortcut?(.apply(action)) }
    }

    @objc private func pick(_ sender: UIKeyCommand) {
        guard markedTextRange == nil, let key = sender.input else { return }
        tools?.selectSuggestion(key)
    }
}

private final class TaskButton: UIButton {
    let marker: MarkdownTaskMarker

    init(marker: MarkdownTaskMarker) {
        self.marker = marker
        super.init(frame: .zero)
        let icon = marker.checked ? "checkmark.circle.fill" : "circle"
        let size = UIImage.SymbolConfiguration(pointSize: 21, weight: .regular)
        setImage(UIImage(systemName: icon, withConfiguration: size), for: .normal)
        tintColor = marker.checked ? .systemGreen : .secondaryLabel
        isSelected = marker.checked
        accessibilityIdentifier = "note.task.\(marker.range.location)"
        accessibilityLabel = marker.label.isEmpty ? MarkdownAction.taskList.label : marker.label
        if marker.checked { accessibilityTraits.insert(.selected) }
    }

    required init?(coder: NSCoder) { nil }
}
