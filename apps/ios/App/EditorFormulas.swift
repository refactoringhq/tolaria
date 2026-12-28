import UIKit

@MainActor
final class EditorFormulas {
    struct Key: Hashable {
        let source: String
        let display: Bool
    }

    struct Item {
        let index: Int
        let key: Key
        let span: NSRange
        let content: NSRange

        func contains(_ selection: NSRange) -> Bool {
            if selection.length > 0 { return NSIntersectionRange(selection, span).length > 0 }
            return span.location < selection.location && selection.location < NSMaxRange(span)
        }
    }

    private(set) var items = [Item]()
    private(set) var images = [Key: UIImage]()
    private(set) var editing = IndexSet()
    private var failed = Set<Key>()
    private var buttons = [Int: UIButton]()
    private var dark = false
    private var pending: Key?
    private var task: Task<Void, Never>?
    private var refresh: ((NSRange) -> Void)?
    var needsLayout: Bool { !items.isEmpty || !buttons.isEmpty }

    func rebuild(_ view: MarkdownTextInput, tokens: [MarkdownToken], refresh: @escaping (NSRange) -> Void) {
        self.refresh = refresh
        let text = view.textStorage.string as NSString
        items = tokens.filter { $0.kind == .math }.enumerated().map { index, token in
            let key = Key(source: text.substring(with: token.content),
                          display: token.content.location - token.range.location > 1)
            return Item(index: index, key: key, span: token.range, content: token.content)
        }
        let keys = Set(items.map(\.key))
        images = images.filter { keys.contains($0.key) }
        failed.formIntersection(keys)
        if let pending, !keys.contains(pending) { cancel() }
        editing = active(in: view)
        view.setNeedsLayout()
    }

    private func active(in view: MarkdownTextInput) -> IndexSet {
        guard view.isFirstResponder else { return [] }
        let selection = view.selectedRange
        return IndexSet(items.compactMap { $0.contains(selection) ? $0.index : nil })
    }

    // The first Backspace after a rendered equation puts the caret inside it.
    // Once the source is visible, deletion is always literal.
    func revealBeforeDeleting(_ range: NSRange) -> MarkdownEdit? {
        guard range.length == 1, let item = items.first(where: { NSMaxRange($0.span) == NSMaxRange(range) }),
              !editing.contains(item.index), images[item.key] != nil else { return nil }
        return MarkdownEdit(NSRange(location: NSMaxRange(item.content), length: 0), "")
    }

    func updateSelection(_ view: MarkdownTextInput) {
        let previous = editing
        editing = active(in: view)
        guard previous != editing else { return }
        let changed = previous.symmetricDifference(editing)
        if let first = changed.first, let last = changed.last {
            refresh?(NSUnionRange(items[first].span, items[last].span))
        }
        view.setNeedsLayout()
    }

    func cancel() {
        task?.cancel()
        task = nil
        pending = nil
    }

    func layout(in view: MarkdownTextInput, visible: ClosedRange<Int>) {
        guard view.markedTextRange == nil else { return }
        updateTheme(view)
        var placed = [Int: UIButton]()
        for item in items where visible.contains(item.span.location) && !view.sections.contains(item.span.location) {
            guard !editing.contains(item.index) else { continue }
            guard images[item.key] != nil else {
                request(item.key, in: view)
                continue
            }
            guard let box = frame(for: item, in: view), box.intersects(view.bounds) else { continue }
            let button = buttons.removeValue(forKey: item.index) ?? makeButton(item.index, view)
            button.accessibilityLabel = item.key.source
            button.isEnabled = view.isEditable
            if button.frame != box { button.frame = box }
            placed[item.index] = button
        }
        buttons.values.forEach { $0.removeFromSuperview() }
        buttons = placed
    }

    private func frame(for item: Item, in view: MarkdownTextInput) -> CGRect? {
        let prefix = NSRange(location: item.span.location, length: 1)
        guard let range = view.textRange(for: prefix) else { return nil }
        let rect = view.firstRect(for: range)
        if !rect.isEmpty { return rect }
        // TextKit can return an empty first rect for an attachment alone on its line.
        let start = view.caretRect(for: range.start)
        guard let image = images[item.key] else { return nil }
        let width = min(210, image.size.width * start.height / image.size.height)
        return CGRect(x: start.minX, y: start.minY, width: max(12, width), height: max(22, start.height))
    }

    private func makeButton(_ index: Int, _ view: MarkdownTextInput) -> UIButton {
        let button = UIButton(type: .custom)
        button.accessibilityIdentifier = "note.formula.\(index)"
        button.addAction(UIAction { [weak self, weak view] _ in
            guard let self, let view, view.isEditable, view.markedTextRange == nil,
                  self.items.indices.contains(index), view.becomeFirstResponder() else { return }
            view.selectedRange = self.items[index].content
            view.scrollRangeToVisible(view.selectedRange)
        }, for: .touchUpInside)
        view.addSubview(button)
        return button
    }

    private func updateTheme(_ view: MarkdownTextInput) {
        let next = view.traitCollection.userInterfaceStyle == .dark
        guard next != dark else { return }
        dark = next
        cancel()
        images.removeAll()
        failed.removeAll()
        refresh?(NSRange(location: 0, length: view.textStorage.length))
    }

    private func request(_ key: Key, in view: MarkdownTextInput) {
        guard pending == nil, !failed.contains(key) else { return }
        pending = key
        let preview = PreviewRequest(kind: key.display ? .displayMath : .inlineMath, source: key.source, dark: false)
        task = Task { [weak self, weak view] in
            let image = await PreviewRenderer.image(for: preview)
            guard !Task.isCancelled, let self, let view, self.pending == key else { return }
            self.pending = nil
            if let image, let trimmed = Self.trim(image, dark: self.dark) {
                self.images[key] = trimmed
                for item in self.items where item.key == key { self.refresh?(item.span) }
            } else {
                self.failed.insert(key)
            }
            view.setNeedsLayout()
        }
    }
}
