import UIKit

enum MarkdownTool {
    case apply(MarkdownAction)
    case complete(MarkdownEdit, timestamp: MarkdownTimestamp? = nil, command: MarkdownSlashCommand? = nil)
    case attachment, clipboard, undo, redo, done

    var timestamp: MarkdownTimestamp? {
        switch self {
        case .apply(let action): action.timestamp
        case .complete(_, let kind, _): kind
        default: nil
        }
    }
}

extension MarkdownAction {
    var sourcePlaceholder: String {
        switch self {
        case .link: tr("mobile.native.linkTitle")
        case .codeBlock: tr("editor.formatting.code")
        default: label
        }
    }

    var label: String {
        switch self {
        case .paragraph: return tr("editor.blockType.paragraph")
        case .mathBlock: return tr("editor.slash.math")
        case .date, .time, .datetime: return tr("editor.slash." + rawValue)
        default: return tr("editor.formatting." + rawValue)
        }
    }
}

@MainActor
final class MarkdownAccessory: UIInputView {
    weak var host: MarkdownTextInput?
    private static let rowHeight: CGFloat = 50
    private var bottomSpace: NSLayoutConstraint?
    var onCommand: ((MarkdownTool) -> Void)?
    private let scroll = UIScrollView()
    private let stack = UIStackView()
    private lazy var toolWidth: NSLayoutConstraint = {
        let fit = stack.widthAnchor.constraint(equalTo: scroll.frameLayoutGuide.widthAnchor)
        fit.priority = UILayoutPriority(999)
        return fit
    }()
    private var catalog = MarkdownCatalog()
    private weak var insertControl: UIButton?
    private var picker: MarkdownPicker?
    private var hiddenMatch: MarkdownCompletion?
    private var preserved: MarkdownPicker.Highlight?
    private var active = Set<MarkdownAction>()

    init() {
        super.init(frame: CGRect(x: 0, y: 0, width: 390, height: Self.rowHeight), inputViewStyle: .keyboard)
        autoresizingMask = [.flexibleWidth, .flexibleHeight]
        backgroundColor = .systemBackground
        isOpaque = true
        allowsSelfSizing = true
        accessibilityLabel = tr("editor.formatting.toolbar")
        let hairline = UIView()
        hairline.backgroundColor = .separator
        let done = button("keyboard", tr("editor.formatting.hideKeyboard"), .done)
        done.setTitleColor(.secondaryLabel, for: .normal)
        done.widthAnchor.constraint(equalToConstant: 44).isActive = true
        addSubview(done)
        addSubview(scroll)
        addSubview(hairline)
        scroll.showsHorizontalScrollIndicator = false
        scroll.addSubview(stack)
        stack.alignment = .center
        [hairline, stack, scroll, done].forEach { $0.translatesAutoresizingMaskIntoConstraints = false }
        let space = bottomAnchor.constraint(equalTo: scroll.bottomAnchor)
        space.priority = UILayoutPriority(999)
        bottomSpace = space
        NSLayoutConstraint.activate([
            space,
            hairline.topAnchor.constraint(equalTo: topAnchor),
            hairline.leadingAnchor.constraint(equalTo: leadingAnchor),
            hairline.trailingAnchor.constraint(equalTo: trailingAnchor),
            hairline.heightAnchor.constraint(equalToConstant: 0.5),
            scroll.leadingAnchor.constraint(equalTo: safeAreaLayoutGuide.leadingAnchor, constant: 5),
            scroll.trailingAnchor.constraint(equalTo: done.leadingAnchor),
            scroll.topAnchor.constraint(equalTo: topAnchor),
            scroll.heightAnchor.constraint(equalToConstant: Self.rowHeight),
            done.trailingAnchor.constraint(equalTo: safeAreaLayoutGuide.trailingAnchor, constant: -5),
            done.centerYAnchor.constraint(equalTo: scroll.centerYAnchor),
            stack.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor),
            stack.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor),
            stack.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor),
            stack.heightAnchor.constraint(equalTo: scroll.frameLayoutGuide.heightAnchor)
        ])
        normalTools()
    }

    required init?(coder: NSCoder) { nil }

    override var intrinsicContentSize: CGSize {
        CGSize(width: UIView.noIntrinsicMetric, height: Self.rowHeight + (bottomSpace?.constant ?? 0))
    }

    override func safeAreaInsetsDidChange() {
        super.safeAreaInsetsDidChange()
        updateBottomSpace()
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        updateBottomSpace()
    }

    private func updateBottomSpace() {
        guard window != nil, let bottomSpace else { return }
        var inset = safeAreaInsets.bottom
        // A hardware keyboard can leave the accessory at the screen edge in a separate window.
        if let app = host?.window, convert(bounds, to: app).maxY > app.safeAreaLayoutGuide.layoutFrame.maxY {
            inset = max(inset, app.safeAreaInsets.bottom)
        }
        guard bottomSpace.constant != inset else { return }
        bottomSpace.constant = inset
        invalidateIntrinsicContentSize()
    }

    func configure(_ next: MarkdownCatalog) {
        guard catalog.id != next.id else { return }
        let refresh = MarkdownToolbarRefresh(from: catalog, to: next, hasPicker: picker != nil)
        catalog = next
        switch refresh {
        case .keep: break
        case .attachment:
            if let insertControl { configureInsert(insertControl) }
        case .picker:
            preserved = picker?.highlight
            normalTools()
        }
    }

    func update(_ input: MarkdownTextInput, source: Bool, syntax: [MarkdownToken]) {
        refreshStyles(input, source: source, syntax: syntax)
        guard input.isEditable, input.isFirstResponder, input.markedTextRange == nil else {
            suspend()
            return
        }
        let match = MarkdownCompletion(in: input.text, selection: input.selectedRange, syntax: syntax,
                                       sourceMode: source)
        guard hiddenMatch != match || picker != nil else { return }
        hiddenMatch = nil
        guard let match else { suspend(); return }
        guard picker?.match != match else { return }
        let candidates = catalog.choices(for: match, label: { $0.label }, commandLabel: { $0.label })
        guard let suggestions = refreshedPicker(for: match, options: candidates) else { return }
        picker = suggestions
        clearItems()
        for option in candidates {
            let item = option.button { [weak self] in self?.commit(option, matching: match) }
            stack.addArrangedSubview(item)
        }
        highlight()
    }

    private func refreshedPicker(for match: MarkdownCompletion, options: [MarkdownChoice]) -> MarkdownPicker? {
        // An empty catalog briefly replaces stale targets during a rebuild.
        // Carry only the highlight through it, never a committable picker.
        if preserved?.match != match { preserved = nil }
        guard !options.isEmpty else {
            if picker != nil { normalTools() }
            return nil
        }
        defer { preserved = nil }
        return MarkdownPicker(match: match, options: options, restoring: preserved)
    }

    private func refreshStyles(_ input: MarkdownTextInput, source: Bool, syntax: [MarkdownToken]) {
        let selection = MarkdownSelection(input.selectedRange, in: input.text)
        let styles = source ? [] : MarkdownAction.active(in: selection, tokens: syntax)
        guard styles != active else { return }
        active = styles
        if picker == nil { updateHighlights() }
    }

    var hasSuggestions: Bool { picker != nil }

    func suspend() {
        preserved = nil
        hiddenMatch = nil
        if picker != nil { normalTools() }
    }

    func selectSuggestion(_ key: String) {
        guard let picker else { return }
        switch key {
        case UIKeyCommand.inputEscape:
            hiddenMatch = picker.match
            self.picker?.dismiss()
            normalTools()
        case "\r", "\t": commit(picker.current, matching: picker.match)
        default:
            self.picker?.move(by: key == UIKeyCommand.inputUpArrow ? -1 : 1)
            highlight()
        }
    }

    @discardableResult
    func commitCurrent() -> Bool {
        guard let picker else { return false }
        return commit(picker.current, matching: picker.match)
    }

    @discardableResult
    private func commit(_ option: MarkdownChoice, matching match: MarkdownCompletion) -> Bool {
        guard let host, host.isFirstResponder, host.isEditable, let picker, picker.match == match else { return false }
        guard let edit = picker.accept(option, in: host.text, selection: host.selectedRange,
                                       composing: host.markedTextRange != nil) else { return false }
        suspend()
        onCommand?(.complete(edit, timestamp: option.action?.timestamp, command: option.command))
        return true
    }

    private func highlight() {
        guard let picker else { return }
        for (index, item) in stack.arrangedSubviews.enumerated() {
            let selected = picker.highlighted == index
            item.backgroundColor = selected ? tintColor.withAlphaComponent(0.13) : .clear
            item.layer.cornerRadius = 13
            if selected {
                item.accessibilityTraits.insert(.selected)
            } else {
                item.accessibilityTraits.remove(.selected)
            }
        }
        layoutIfNeeded()
        let current = stack.arrangedSubviews[picker.highlighted]
        let frame = current.convert(current.bounds, to: scroll)
        scroll.scrollRectToVisible(frame, animated: !UIAccessibility.isReduceMotionEnabled)
    }

    private func clearItems() {
        toolWidth.isActive = false
        stack.distribution = .fill
        stack.arrangedSubviews.forEach { $0.removeFromSuperview() }
        scroll.contentOffset = .zero
    }

    private func normalTools() {
        let offset = picker == nil ? scroll.contentOffset : .zero
        picker = nil
        clearItems()
        let tools = [
            button("text-b", MarkdownAction.bold.label, .apply(.bold)),
            button("text-italic", MarkdownAction.italic.label, .apply(.italic)),
            button("link", MarkdownAction.link.label, .apply(.link)),
            menu("text-h", "headings", MarkdownAction.headings + [.paragraph]),
            menu("list-bullets", "lists", MarkdownAction.lists + [.indent, .outdent]),
            insertMenu(),
            menu("dots-three", "more", [.strikethrough, .code, .highlight, .quote], extra: [
                action(.clipboard, tr("command.note.pastePlainText"), image: .phosphor("clipboard-text")),
                tableCommands()
            ])
        ]
        tools.forEach { stack.addArrangedSubview($0) }
        updateHighlights()
        stack.distribution = .fillEqually
        toolWidth.isActive = true
        scroll.contentOffset = offset
    }
}

private extension MarkdownAccessory {
    func updateHighlights() {
        for case let button as FormattingButton in stack.arrangedSubviews {
            button.highlightStyles(active)
        }
    }

    func action(_ tool: MarkdownTool, _ label: String, image: UIImage? = nil) -> UIAction {
        let result = UIAction(title: label, image: image) { [weak self] _ in self?.onCommand?(tool) }
        if case .apply(let item) = tool {
            result.image = item.suggestionIcon
            if active.contains(item) { result.state = .on }
        }
        return result
    }

    func menu(
        _ icon: String, _ key: String, _ items: [MarkdownAction], extra: [UIMenuElement] = []
    ) -> UIButton {
        let control = button(icon, tr("editor.formatting." + key))
        control.formats = items
        control.menu = UIMenu(children: [formatActions(items)] + extra)
        control.showsMenuAsPrimaryAction = true
        return control
    }

    // The buttons outlive the selection. Resolve checkmarks at menu presentation.
    func formatActions(_ items: [MarkdownAction]) -> UIDeferredMenuElement {
        UIDeferredMenuElement.uncached { [weak self] complete in
            guard let self else { complete([]); return }
            complete(items.map { self.action(.apply($0), $0.label) })
        }
    }

    func button(_ icon: String, _ label: String, _ tool: MarkdownTool? = nil) -> FormattingButton {
        let control = FormattingButton(type: .system)
        control.accessibilityLabel = label
        control.titleLabel?.font = UIFont(name: "Phosphor", size: 23)
        control.setTitle(Phosphor.glyph(icon), for: .normal)
        control.setTitleColor(.label, for: .normal)
        if let tool {
            let tap = UIAction { [weak self] _ in self?.onCommand?(tool) }
            control.addAction(tap, for: .touchUpInside)
        }
        if case .apply(let item) = tool { control.formats = [item] }
        control.widthAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        control.heightAnchor.constraint(equalToConstant: 44).isActive = true
        return control
    }
}

private extension MarkdownAccessory {
    func insertMenu() -> UIButton {
        let control = button("plus", tr("editor.formatting.insert"))
        insertControl = control
        configureInsert(control)
        control.showsMenuAsPrimaryAction = true
        return control
    }

    func configureInsert(_ control: UIButton) {
        let blocks: [MarkdownAction] = [.table, .codeBlock, .mathBlock, .mermaid, .whiteboard, .divider]
        control.menu = UIMenu(children: [formatActions([.wikilink]), attachmentMenu(), formatActions(blocks)])
    }

    func attachmentMenu() -> UIMenuElement {
        let title = tr("editor.formatting.attachment")
        let icon = UIImage.phosphor("paperclip")
        let pick = action(.attachment, title, image: icon)
        guard !catalog.media.isEmpty else { return pick }
        let files = UIDeferredMenuElement.uncached { [weak self] complete in
            guard let self, let input = self.host else { complete([]); return }
            let selection = input.selectedRange
            let snapshot = input.text ?? ""
            let items = self.catalog.media.map { media in
                media.menuItem { [weak self, weak input] in
                    guard let self, let input, self.host === input, input.isEditable, input.markedTextRange == nil,
                          input.selectedRange == selection, input.text.utf8.elementsEqual(snapshot.utf8),
                          self.catalog.allowsInsertion(of: media) else { return }
                    self.onCommand?(.complete(MarkdownEdit(selection, media.markdown)))
                }
            }
            complete(items)
        }
        return UIMenu(title: title, image: icon, children: [pick, files])
    }
}

private final class FormattingButton: UIButton {
    var formats: [MarkdownAction] = []

    func highlightStyles(_ active: Set<MarkdownAction>) {
        let selected = !active.isDisjoint(with: formats)
        guard accessibilityTraits.contains(.selected) != selected else { return }
        if selected {
            accessibilityTraits.insert(.selected)
        } else {
            accessibilityTraits.remove(.selected)
        }
        backgroundColor = selected ? tintColor.withAlphaComponent(0.13) : .clear
        setTitleColor(selected ? .tintColor : .label, for: .normal)
        layer.cornerRadius = 11
    }
}
