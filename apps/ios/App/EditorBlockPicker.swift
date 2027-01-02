import UIKit

/// A typed slash keeps TextKit as first responder. The toolbar opens a separate
/// filter so searching never inserts a slash or replaces the selection.
final class EditorBlockPicker: UIView, UITextFieldDelegate {
    let context: BlockMenu?
    var onFilter: ((String) -> Void)?
    var onChoose: ((MarkdownChoice) -> Void)?
    var onClose: ((Bool) -> Void)?
    private let slash = UILabel()
    private let filter = BlockFilter()
    private let clear = UIButton(type: .system)
    private let divider = UIView()
    private let list = UIScrollView()
    private let empty = UILabel()
    private var choices: [MarkdownChoice] = []
    private var rows: [UIButton] = []
    private var selected = 0
    var hasSelection: Bool { choices.indices.contains(selected) }

    init(context: BlockMenu?) {
        self.context = context
        super.init(frame: .zero)
        accessibilityIdentifier = "note.blocks"
        accessibilityLabel = tr("editor.slash.insertBlock")
        backgroundColor = .secondarySystemGroupedBackground
        layer.cornerRadius = 19
        layer.cornerCurve = .continuous
        layer.shadowOffset = CGSize(width: 0, height: 8)
        layer.shadowOpacity = 0.14
        layer.shadowRadius = 18
        layer.borderWidth = 0.5
        divider.backgroundColor = .separator
        empty.text = tr("editor.find.noMatches")
        empty.textColor = .secondaryLabel
        empty.textAlignment = .center
        empty.accessibilityIdentifier = "note.blocks.empty"
        [slash, filter, clear, divider, list].forEach { addSubview($0) }
        list.addSubview(empty)
        configureHeader()
    }

    required init?(coder: NSCoder) { nil }

    private func configureHeader() {
        slash.text = "/"
        slash.textColor = tintColor
        slash.font = .systemFont(ofSize: 20, weight: .semibold)
        slash.isAccessibilityElement = false
        filter.delegate = self
        filter.placeholder = tr("editor.slash.placeholder")
        filter.accessibilityLabel = tr("editor.slash.filter")
        filter.accessibilityIdentifier = "note.blocks.query"
        filter.isUserInteractionEnabled = context != nil
        filter.isAccessibilityElement = context != nil
        filter.font = .preferredFont(forTextStyle: .callout)
        filter.adjustsFontForContentSizeCategory = true
        filter.autocapitalizationType = .none
        filter.autocorrectionType = .no
        filter.spellCheckingType = .no
        filter.returnKeyType = .done
        filter.onKey = { [weak self] in self?.handle($0, backwards: $1) }
        filter.addAction(UIAction { [weak self] _ in
            guard let self, filter.markedTextRange == nil else { return }
            onFilter?(filter.text ?? "")
        }, for: .editingChanged)
        clear.setImage(.phosphor("x", size: 17), for: .normal)
        clear.tintColor = .secondaryLabel
        clear.accessibilityLabel = tr("editor.slash.close")
        clear.accessibilityIdentifier = "note.blocks.close"
        clear.addAction(UIAction { [weak self] _ in self?.onClose?(true) }, for: .touchUpInside)
    }

    func focus() {
        if context != nil, !filter.becomeFirstResponder() { onClose?(true) }
    }

    func textFieldShouldReturn(_ textField: UITextField) -> Bool {
        if textField.markedTextRange == nil { accept() }
        return false
    }

    func textFieldDidEndEditing(_ textField: UITextField) {
        onClose?(false)
    }

    override func accessibilityPerformEscape() -> Bool {
        onClose?(true)
        return true
    }

    private var rowHeight: CGFloat { max(44, ceil(filter.font?.lineHeight ?? 20) + 18) }

    func place(in input: MarkdownTextInput) {
        guard let parent = superview, input.superview === parent else { return }
        let range = context?.selection ?? input.selectedRange
        guard let start = input.textRange(for: range)?.start else { return }
        let caret = input.convert(input.caretRect(for: start), to: parent)
        var area = parent.bounds
        let keyboard = parent.keyboardLayoutGuide.layoutFrame
        if keyboard.height > 0 { area.size.height = min(area.height, max(0, keyboard.minY - area.minY)) }
        let desired = 59 + rowHeight * CGFloat(max(1, rows.count))
        let next = BlockMenu.frame(near: caret, in: area, tablet: traitCollection.userInterfaceIdiom == .pad,
                                   height: desired)
        if frame != next { frame = next }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        layer.borderColor = UIColor.separator.resolvedColor(with: traitCollection).cgColor
        let width = bounds.width
        let rtl = effectiveUserInterfaceLayoutDirection == .rightToLeft
        slash.frame = CGRect(x: rtl ? width - 25 : 16, y: 3, width: 12, height: 44)
        clear.frame = CGRect(x: rtl ? 3 : width - 47, y: 3, width: 44, height: 44)
        filter.frame = CGRect(x: rtl ? 47 : 32, y: 3, width: max(0, width - 79), height: 44)
        divider.frame = CGRect(x: 6, y: 48, width: max(0, width - 12), height: 0.5)
        list.frame = CGRect(x: 5, y: 53, width: max(0, width - 10), height: max(0, bounds.height - 59))
        for (index, row) in rows.enumerated() {
            row.frame = CGRect(x: 0, y: CGFloat(index) * rowHeight, width: list.bounds.width, height: rowHeight)
        }
        empty.frame = CGRect(origin: .zero, size: list.bounds.size)
        list.contentSize = CGSize(width: list.bounds.width, height: CGFloat(rows.count) * rowHeight)
    }

    func show(_ options: [MarkdownChoice], query: String, highlighted: Int = 0) {
        if context == nil { filter.text = query }
        choices = options
        selected = highlighted
        rows.forEach { $0.removeFromSuperview() }
        rows = choices.enumerated().map { index, choice in
            let row = choice.blockButton { [weak self] in self?.choose(choice) }
            list.addSubview(row)
            style(row, selected: index == highlighted)
            return row
        }
        empty.isHidden = !choices.isEmpty
        list.contentOffset = .zero
        setNeedsLayout()
    }

    private func choose(_ choice: MarkdownChoice) {
        guard filter.markedTextRange == nil, choices.contains(choice) else { return }
        onChoose?(choice)
    }

    @discardableResult
    func accept() -> Bool {
        guard hasSelection else { return false }
        choose(choices[selected])
        return true
    }

    func handle(_ key: String, backwards: Bool) {
        switch key {
        case UIKeyCommand.inputEscape: onClose?(true)
        case "\r": accept()
        default:
            guard !rows.isEmpty else { return }
            let delta = backwards || key == UIKeyCommand.inputUpArrow ? -1 : 1
            style(rows[selected], selected: false)
            selected = (selected + rows.count + delta) % rows.count
            let row = rows[selected]
            style(row, selected: true)
            layoutIfNeeded()
            list.scrollRectToVisible(row.frame, animated: !UIAccessibility.isReduceMotionEnabled)
            if UIAccessibility.isVoiceOverRunning { UIAccessibility.post(notification: .layoutChanged, argument: row) }
        }
    }

    private func style(_ row: UIButton, selected: Bool) {
        row.backgroundColor = selected ? tintColor.withAlphaComponent(0.10) : .clear
        row.configuration?.baseForegroundColor = selected ? tintColor : .label
        if selected { row.accessibilityTraits.insert(.selected) } else { row.accessibilityTraits.remove(.selected) }
    }
}

private final class BlockFilter: UITextField {
    var onKey: ((String, Bool) -> Void)?

    override var keyCommands: [UIKeyCommand]? {
        guard markedTextRange == nil else { return nil }
        let keys = [UIKeyCommand.inputEscape, UIKeyCommand.inputUpArrow, UIKeyCommand.inputDownArrow, "\t"]
        var commands = keys.map { UIKeyCommand(input: $0, modifierFlags: [], action: #selector(handle(_:))) }
        commands.append(UIKeyCommand(input: "\t", modifierFlags: .shift, action: #selector(handle(_:))))
        commands.forEach { $0.wantsPriorityOverSystemBehavior = true }
        return commands
    }

    @objc private func handle(_ command: UIKeyCommand) {
        guard let key = command.input, markedTextRange == nil else { return }
        onKey?(key, command.modifierFlags.contains(.shift))
    }
}

extension MarkdownAction {
    var blockTitle: String? {
        switch self {
        case .heading2: tr("editor.slash.heading")
        case .mermaid: tr("editor.slash.mermaid")
        default: nil
        }
    }
}

@MainActor
private extension MarkdownChoice {
    var blockTitle: String { action?.blockTitle ?? title }

    func blockButton(_ run: @escaping () -> Void) -> UIButton {
        let control = UIButton(type: .system, primaryAction: UIAction { _ in run() })
        var config = UIButton.Configuration.plain()
        config.image = action?.suggestionIcon ?? symbol.flatMap { UIImage.phosphor($0, size: 19) }
        config.title = blockTitle
        config.titleLineBreakMode = .byTruncatingTail
        config.imagePadding = 13
        config.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: 12, bottom: 0, trailing: 12)
        config.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { input in
            var attributes = input
            let font = UIFont.systemFont(ofSize: 16, weight: .medium)
            attributes.font = UIFontMetrics(forTextStyle: .callout).scaledFont(for: font)
            return attributes
        }
        control.configuration = config
        control.contentHorizontalAlignment = .leading
        control.accessibilityLabel = action == .heading2 ? title : blockTitle
        control.accessibilityIdentifier = "note.suggestion./." + title
        control.layer.cornerRadius = 12
        return control
    }
}
