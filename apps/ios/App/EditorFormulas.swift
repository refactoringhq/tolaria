import UIKit

@MainActor
final class EditorFormulas {
    struct Key: Hashable {
        let source: String
        let display: Bool
        var block: BlockPreviewKind?
    }

    struct Item {
        var index: Int
        let key: Key
        let span: NSRange
        let content: NSRange
        let identifier: String
        var cells: [NSRange] = []

        func contains(_ selection: NSRange) -> Bool {
            if selection.length > 0 { return NSIntersectionRange(selection, span).length > 0 }
            if key.block == .table { return (span.location...NSMaxRange(span)).contains(selection.location) }
            return span.location < selection.location && selection.location < NSMaxRange(span)
        }
    }

    private(set) var items = [Item]()
    private(set) var images = [Key: EditorPreview]()
    private(set) var editing = IndexSet()
    private var failed = Set<Key>()
    private var buttons = [Int: BlockPreviewControl]()
    private(set) var style: BlockPreviewStyle?
    var match: NSRange?
    private var pending: Key?
    private var task: Task<Void, Never>?
    private var resizeTask: Task<Void, Never>?
    private var refresh: ((NSRange) -> Void)?
    var hasEquations: Bool { items.contains { $0.key.block == nil } }
    var needsLayout: Bool { !items.isEmpty || !buttons.isEmpty }

    func rebuild(_ view: MarkdownTextInput, tokens: [MarkdownToken], raw: Bool,
                 refresh: @escaping (NSRange) -> Void) {
        self.refresh = refresh
        items = Self.previews(in: view.textStorage.string, tokens: tokens, raw: raw)
        let keys = Set(items.map(\.key))
        images = images.filter { keys.contains($0.key) }
        failed.formIntersection(keys)
        if let pending, !keys.contains(pending) { cancel() }
        editing = active(in: view)
        view.setNeedsLayout()
    }

    private func active(in view: MarkdownTextInput) -> IndexSet {
        let selection = view.isFirstResponder ? view.selectedRange : nil
        let focused = [selection, match].compactMap { $0 }
        guard !focused.isEmpty else { return [] }
        return IndexSet(items.compactMap { item in
            focused.contains(where: item.contains) ? item.index : nil
        })
    }

    // The first Backspace after a rendered block puts the caret inside it.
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
        resizeTask?.cancel()
        resizeTask = nil
        pending = nil
    }

    func layout(in view: MarkdownTextInput, visible: ClosedRange<Int>) {
        guard view.markedTextRange == nil else { return }
        updateTheme(view)
        var placed = [Int: BlockPreviewControl]()
        for item in items where visible.overlaps(item.span.location...NSMaxRange(item.span)) {
            guard !editing.contains(item.index), !view.sections.contains(item.span.location) else { continue }
            guard let preview = images[item.key] else {
                request(item.key, in: view)
                continue
            }
            guard let box = frame(for: item, image: preview.image, in: view),
                  box.intersects(view.bounds) else { continue }
            let control = buttons.removeValue(forKey: item.index) ?? makeButton(item.index, view)
            control.button.accessibilityIdentifier = item.identifier
            control.button.accessibilityLabel = preview.accessibilityLabel ?? item.key.source
            control.button.isEnabled = view.isEditable
            control.display(preview, in: box, item: item, selection: view.selectedRange)
            placed[item.index] = control
        }
        buttons.values.forEach { $0.removeFromSuperview() }
        buttons = placed
    }

    private func frame(for item: Item, image: UIImage, in view: MarkdownTextInput) -> CGRect? {
        let prefix = NSRange(location: item.span.location, length: 1)
        guard let range = view.textRange(for: prefix) else { return nil }
        if let kind = item.key.block, let style {
            let rect = view.firstRect(for: range)
            let size = Self.projection(image, width: style.width, kind: kind)
            let top = rect.isEmpty ? view.caretRect(for: range.start).minY : rect.minY
            return CGRect(x: view.textContainerInset.left, y: top, width: size.width, height: size.height)
        }
        return equationFrame(for: item, image: image, in: view, range: range)
    }

    private func equationFrame(
        for item: Item, image: UIImage, in view: MarkdownTextInput, range: UITextRange
    ) -> CGRect {
        if item.key.display,
           let target = displayTarget(item, in: view.textStorage, caret: view.caretRect(for: range.start)) {
            return target
        }
        let rect = view.firstRect(for: range)
        if !rect.isEmpty { return rect }
        // TextKit can return an empty first rect for an attachment alone on its line.
        let start = view.caretRect(for: range.start)
        let width = min(210, image.size.width * start.height / image.size.height)
        return CGRect(x: start.minX, y: start.minY, width: max(12, width), height: max(22, start.height))
    }

    private func makeButton(_ index: Int, _ view: MarkdownTextInput) -> BlockPreviewControl {
        let control = BlockPreviewControl()
        control.onOpen = { [weak self, weak view] point in
            guard let self, let view, self.items.indices.contains(index) else { return }
            let item = self.items[index]
            guard let preview = self.images[item.key],
                  view.beginEditing(at: preview.selection(at: point, in: item)) else { return }
            view.scrollRangeToVisible(view.selectedRange)
        }
        view.addSubview(control)
        return control
    }

    private func updateTheme(_ view: MarkdownTextInput) {
        let next = BlockPreviewStyle(view)
        guard next != style else { return }
        let appearanceChanged = style.map { $0.dark != next.dark || $0.category != next.category } ?? true
        style = next
        guard !images.isEmpty || !failed.isEmpty || pending != nil else { return }
        if appearanceChanged {
            invalidateRenderedPreviews(in: view)
        } else {
            scheduleResizeInvalidation(in: view)
        }
    }

    private func scheduleResizeInvalidation(in view: MarkdownTextInput) {
        resizeTask?.cancel()
        resizeTask = Task { [weak self, weak view] in
            do { try await Task.sleep(for: .milliseconds(150)) } catch { return }
            guard let self, let view else { return }
            self.resizeTask = nil
            self.invalidateRenderedPreviews(in: view)
        }
    }

    private func invalidateRenderedPreviews(in view: MarkdownTextInput) {
        cancel()
        images.removeAll()
        failed.removeAll()
        refresh?(NSRange(location: 0, length: view.textStorage.length))
    }

    private static func render(_ key: Key, style: BlockPreviewStyle) async -> EditorPreview? {
        if let block = key.block { return await style.render(block, source: key.source) }
        let preview = PreviewRequest(kind: key.display ? .displayMath : .inlineMath, source: key.source, dark: false)
        guard let image = await PreviewRenderer.image(for: preview) else { return nil }
        return EditorPreview(trim(image, dark: style.dark))
    }

    private func request(_ key: Key, in view: MarkdownTextInput) {
        guard let style, style.width >= 80, pending == nil, !failed.contains(key) else { return }
        pending = key
        task = Task { [weak self, weak view] in
            let image = await Self.render(key, style: style)
            guard !Task.isCancelled, let self, let view, self.pending == key else { return }
            self.pending = nil
            if let image {
                self.images[key] = image
                for item in self.items where item.key == key { self.refresh?(item.span) }
            } else {
                self.failed.insert(key)
            }
            view.setNeedsLayout()
        }
    }
}
