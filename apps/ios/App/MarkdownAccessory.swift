import UIKit

enum MarkdownTool {
    case apply(MarkdownAction, replacing: MarkdownCompletion? = nil)
    case complete(MarkdownEdit, timestamp: MarkdownTimestamp? = nil, command: MarkdownSlashCommand? = nil)
    case attachment, clipboard, undo, redo, done

    var timestamp: MarkdownTimestamp? {
        switch self {
        case .apply(let action, _): action.timestamp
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
    var onBlock: ((MarkdownChoice, BlockMenu) -> Void)?
    var onFilterDismiss: (() -> Void)?
    var blockPanel: EditorBlockPicker?
    var blockQuery: MarkdownCompletion?
    private(set) var sourceMode = false
    private let scroll = UIScrollView()
    private let stack = UIStackView()
    private lazy var toolWidth: NSLayoutConstraint = {
        let fit = stack.widthAnchor.constraint(equalTo: scroll.frameLayoutGuide.widthAnchor)
        fit.priority = UILayoutPriority(999)
        return fit
    }()
    private(set) var catalog = MarkdownCatalog()
    private var picker: MarkdownPicker?
    var hiddenMatch: MarkdownCompletion?
    private var preserved: MarkdownPicker.Highlight?
    private(set) var active = Set<MarkdownAction>()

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
        layoutToolbar(done: done, hairline: hairline)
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
            if picker == nil { normalTools() }
        case .picker:
            preserved = picker?.highlight
            normalTools()
        }
    }

    func update(_ input: MarkdownTextInput, source: Bool, syntax: [MarkdownToken]) {
        updateSourceMode(source)
        if filteringBlocks { return }
        refreshStyles(input, source: source, syntax: syntax)
        guard input.isEditable, input.isFirstResponder, input.markedTextRange == nil else {
            suspend()
            return
        }
        let match = MarkdownCompletion(in: input.text, selection: input.selectedRange, syntax: syntax,
                                       sourceMode: source)
        guard hiddenMatch != match || hasSuggestions else { return }
        hiddenMatch = nil
        guard let match else { suspend(); return }
        if match.trigger == .slash {
            if picker != nil { normalTools() }
            showTypedBlocks(match, in: input)
            return
        }
        showInlineSuggestions(match)
    }

    private func updateSourceMode(_ source: Bool) {
        guard sourceMode != source else { return }
        sourceMode = source
        suspend()
        normalTools()
    }

    private func showInlineSuggestions(_ match: MarkdownCompletion) {
        closeBlocks()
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

    var hasSuggestions: Bool { picker != nil || blockPanel != nil }
    var filteringBlocks: Bool { blockPanel?.context != nil }

    func suspend() {
        closeBlocks()
        preserved = nil
        hiddenMatch = nil
        if picker != nil { normalTools() }
    }

    func selectSuggestion(_ key: String, backwards: Bool) {
        if let blockPanel { return blockPanel.handle(key, backwards: backwards) }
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
        if let blockPanel { return blockPanel.accept() }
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

    func normalTools() {
        let offset = picker == nil ? scroll.contentOffset : .zero
        picker = nil
        clearItems()
        let tools = toolbarButtons()
        tools.forEach { stack.addArrangedSubview($0) }
        updateHighlights()
        stack.distribution = .fillEqually
        toolWidth.isActive = true
        scroll.contentOffset = offset
    }
}

private extension MarkdownAccessory {
    private func layoutToolbar(done: UIButton, hairline: UIView) {
        let left = safeAreaLayoutGuide.leadingAnchor
        guard UIDevice.current.userInterfaceIdiom == .pad else {
            scroll.leadingAnchor.constraint(equalTo: left, constant: 5).isActive = true
            scroll.trailingAnchor.constraint(equalTo: done.leadingAnchor).isActive = true
            return
        }
        hairline.isHidden = true
        isOpaque = false
        backgroundColor = .clear
        let surface = UIVisualEffectView(effect: UIBlurEffect(style: .systemMaterial))
        surface.layer.cornerRadius = 24
        surface.clipsToBounds = true
        surface.translatesAutoresizingMaskIntoConstraints = false
        surface.isUserInteractionEnabled = false
        insertSubview(surface, belowSubview: scroll)
        let center = scroll.centerXAnchor.constraint(equalTo: safeAreaLayoutGuide.centerXAnchor)
        center.priority = .defaultHigh
        let width = scroll.widthAnchor.constraint(equalToConstant: 332)
        width.priority = UILayoutPriority(999)
        NSLayoutConstraint.activate([
            center, width, scroll.leadingAnchor.constraint(greaterThanOrEqualTo: left, constant: 5),
            scroll.trailingAnchor.constraint(lessThanOrEqualTo: done.leadingAnchor, constant: -5),
            surface.leadingAnchor.constraint(equalTo: scroll.leadingAnchor),
            surface.trailingAnchor.constraint(equalTo: scroll.trailingAnchor),
            surface.centerYAnchor.constraint(equalTo: scroll.centerYAnchor),
            surface.heightAnchor.constraint(equalToConstant: 46)
        ])
    }

    func updateHighlights() {
        for case let button as FormattingButton in stack.arrangedSubviews {
            button.highlightStyles(active)
        }
    }
}
