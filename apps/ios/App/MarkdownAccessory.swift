import UIKit

enum MarkdownTool {
    case apply(MarkdownAction)
    case complete(MarkdownEdit, timestamp: MarkdownTimestamp? = nil)
    case attachment, clipboard, undo, redo, done

    var timestamp: MarkdownTimestamp? {
        switch self {
        case .apply(let action): action.timestamp
        case .complete(_, let kind): kind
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
    private weak var attachmentControl: UIButton?
    private var picker: MarkdownPicker?
    private var hiddenMatch: MarkdownCompletion?
    private var preserved: MarkdownPicker.Highlight?
    private var active = Set<MarkdownAction>()
    private var expanded = false

    init() {
        super.init(frame: CGRect(x: 0, y: 0, width: 390, height: Self.rowHeight), inputViewStyle: .keyboard)
        autoresizingMask = [.flexibleWidth, .flexibleHeight]
        backgroundColor = .systemBackground
        isOpaque = true
        allowsSelfSizing = true
        accessibilityLabel = tr("editor.formatting.toolbar")
        let done = button("keyboard", tr("editor.formatting.hideKeyboard"), .done)
        done.setTitleColor(.secondaryLabel, for: .normal)
        done.widthAnchor.constraint(equalToConstant: 50).isActive = true
        addSubview(done)
        addSubview(scroll)
        scroll.showsHorizontalScrollIndicator = false
        scroll.addSubview(stack)
        stack.alignment = .center
        [stack, scroll, done].forEach { $0.translatesAutoresizingMaskIntoConstraints = false }
        let space = bottomAnchor.constraint(equalTo: scroll.bottomAnchor)
        space.priority = UILayoutPriority(999)
        bottomSpace = space
        NSLayoutConstraint.activate([
            space,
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
        let wide = traitCollection.userInterfaceIdiom == .pad && safeAreaLayoutGuide.layoutFrame.width >= 660
        if expanded != wide {
            expanded = wide
            if picker == nil { normalTools() }
        }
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
            if let attachmentControl { configureAttachment(attachmentControl) }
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
        let candidates = catalog.choices(for: match, label: { $0.label })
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
        if picker == nil { normalTools() }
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
        onCommand?(.complete(edit, timestamp: option.action?.timestamp))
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
        let formats: [MarkdownAction] = [.bold, .italic, .strikethrough, .highlight, .code, .quote]
        let tools = [
            menu("text-aa", "toolbar", formats + [.paragraph] + MarkdownAction.headings),
            button("list-checks", MarkdownAction.taskList.label, .apply(.taskList)),
            button("link", MarkdownAction.wikilink.label, .apply(.wikilink)),
            attachmentButton(),
            insertMenu()
        ]
        (quickTools + tools).forEach { stack.addArrangedSubview($0) }
        stack.distribution = .fillEqually
        toolWidth.isActive = true
        scroll.contentOffset = offset
    }
}

private extension MarkdownAccessory {
    func insertMenu() -> UIButton {
        let lists = MarkdownAction.lists + [.indent, .outdent]
        let choices = lists.map { action(.apply($0), $0.label) }
        let extra: [UIMenuElement] = [
            UIMenu(title: tr("editor.formatting.lists"), children: choices),
            action(.clipboard, tr("command.note.pastePlainText"))
        ]
        let control = menu("dots-three", "insert", [.link] + MarkdownAction.blocks, extra: extra)
        // Checklist has its own selected button beside Formatting.
        if !active.isDisjoint(with: [.bulletList, .orderedList]) { markActive(control) }
        return control
    }

    var quickTools: [UIButton] {
        guard expanded else { return [] }
        let items: [(MarkdownAction, String)] = [
            (.bold, "text-b"), (.italic, "text-italic"), (.strikethrough, "text-strikethrough"),
            (.highlight, "highlighter"), (.code, "code")
        ]
        return items.map { button($0.1, $0.0.label, .apply($0.0)) }
    }

    func action(_ tool: MarkdownTool, _ label: String) -> UIAction {
        let result = UIAction(title: label) { [weak self] _ in self?.onCommand?(tool) }
        if case .apply(let item) = tool, active.contains(item) { result.state = .on }
        return result
    }

    func menu(
        _ icon: String, _ key: String, _ items: [MarkdownAction], extra: [UIMenuElement] = []
    ) -> UIButton {
        let control = button(icon, tr("editor.formatting." + key))
        if !active.isDisjoint(with: items) { markActive(control) }
        control.menu = UIMenu(children: items.map { action(.apply($0), $0.label) } + extra)
        control.showsMenuAsPrimaryAction = true
        return control
    }

    func markActive(_ button: UIButton) {
        button.accessibilityTraits.insert(.selected)
        button.backgroundColor = tintColor.withAlphaComponent(0.13)
        button.setTitleColor(.tintColor, for: .normal)
        button.layer.cornerRadius = 11
    }

    func button(_ icon: String, _ label: String, _ tool: MarkdownTool? = nil) -> UIButton {
        let control = UIButton(type: .system)
        control.accessibilityLabel = label
        control.titleLabel?.font = UIFont(name: "Phosphor", size: 23)
        control.setTitle(Phosphor.glyph(icon), for: .normal)
        control.setTitleColor(.label, for: .normal)
        if let tool { control.addAction(action(tool, ""), for: .touchUpInside) }
        if case .apply(let item) = tool, active.contains(item) { markActive(control) }
        control.widthAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        control.heightAnchor.constraint(equalToConstant: 44).isActive = true
        return control
    }
}

private extension MarkdownAccessory {
    func attachmentButton() -> UIButton {
        let button = button("paperclip", tr("editor.formatting.attachment"), .attachment)
        attachmentControl = button
        configureAttachment(button)
        return button
    }

    func configureAttachment(_ button: UIButton) {
        guard !catalog.media.isEmpty else {
            button.showsMenuAsPrimaryAction = false
            button.menu = nil
            return
        }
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
        let title = tr("editor.formatting.attachment")
        button.menu = UIMenu(children: [action(.attachment, title), files])
        button.showsMenuAsPrimaryAction = true
    }
}
