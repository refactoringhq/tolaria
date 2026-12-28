import UIKit

extension EditorFormulas {
    /// A table owns its cells, including any inline formulas.
    static func previews(in text: String, tokens: [MarkdownToken], raw: Bool) -> [Item] {
        guard !raw else { return [] }
        let string = text as NSString
        let blocks = blockItems(in: text, string: string)
        var covered = IndexSet()
        for block in blocks { covered.insert(integersIn: block.span.location..<NSMaxRange(block.span)) }
        let math = tokens.filter { $0.kind == .math && !covered.contains($0.range.location) }
        let formulas = math.enumerated().map { index, token in
            let key = Key(source: string.substring(with: token.content),
                          display: token.content.location - token.range.location > 1)
            return Item(index: index, key: key, span: token.range, content: token.content,
                        identifier: "note.formula.\(index)")
        }
        let ordered = (formulas + blocks).sorted { $0.span.location < $1.span.location }
        return ordered.enumerated().map { index, entry in
            var item = entry
            item.index = index
            return item
        }
    }

    private static func blockItems(in text: String, string: NSString) -> [Item] {
        guard text.contains("|") || text.contains("~~~") || text.contains("```") else { return [] }
        let blocks = MarkdownBlocks(text)
        var counts: [BlockPreviewKind: Int] = [:]
        func item(_ kind: BlockPreviewKind, _ range: NSRange, caret: Int) -> Item {
            let number = counts[kind, default: 0]
            counts[kind] = number + 1
            let key = Key(source: string.substring(with: range), display: true, block: kind)
            return Item(index: 0, key: key, span: range, content: NSRange(location: caret, length: 0),
                        identifier: "note.block.\(kind.rawValue).\(number)")
        }
        let tables = blocks.tables.map { table in
            let cells = table.contentRanges
            let caret = cells.first.map(NSMaxRange) ?? table.range.location
            var preview = item(.table, table.range, caret: caret)
            preview.cells = cells
            return preview
        }
        return tables + blocks.sources.compactMap { source in
            guard let kind = BlockPreviewKind(source) else { return nil }
            return item(kind, source.range, caret: source.bodyRange.location)
        }
    }

    static func projection(_ image: UIImage, width: CGFloat, kind: BlockPreviewKind) -> CGSize {
        let factor = kind == .mermaid ? min(width / max(1, image.size.width), 360 / max(1, image.size.height)) : 1
        return CGSize(width: min(width, image.size.width * factor), height: image.size.height * factor)
    }
}

/// A wide table scrolls within the page. A tap still opens the original Markdown.
final class BlockPreviewControl: UIScrollView {
    let button = UIButton(type: .custom)
    var onOpen: ((CGPoint?) -> Void)?

    init() {
        super.init(frame: .zero)
        contentInsetAdjustmentBehavior = .never
        showsVerticalScrollIndicator = false
        button.addTarget(self, action: #selector(openPreview(_:event:)), for: .touchUpInside)
        addSubview(button)
    }

    required init?(coder: NSCoder) { nil }

    @objc private func openPreview(_ sender: UIButton, event: UIEvent?) {
        onOpen?(event?.touches(for: sender)?.first?.location(in: sender))
    }

    override func touchesShouldCancel(in view: UIView) -> Bool {
        view === button || super.touchesShouldCancel(in: view)
    }

    func display(_ preview: EditorPreview, in box: CGRect, item: EditorFormulas.Item, selection: NSRange) {
        let image = preview.image
        let block = item.key.block
        // Cover spelling marks at the edges of the collapsed source lines.
        let margin: CGFloat = block == nil ? 0 : 3
        let viewport = box.insetBy(dx: -margin, dy: -margin)
        if frame != viewport { frame = viewport }
        let wide = block == .table && image.size.width > box.width + 1
        let size = wide ? image.size : box.size
        let content = CGSize(width: size.width + 2 * margin, height: size.height + 2 * margin)
        if content != contentSize {
            contentSize = content
            // Restore the edited column once. Subsequent layouts must leave a user's pan alone.
            let offset = preview.initialOffset(for: selection, in: item, width: box.width)
            contentOffset = CGPoint(x: offset, y: 0)
        }
        isScrollEnabled = wide
        button.frame = CGRect(origin: CGPoint(x: margin, y: margin), size: size)
        setPicture(block == nil ? nil : image)
    }

    private func setPicture(_ picture: UIImage?) {
        backgroundColor = picture == nil ? .clear : .systemBackground
        guard button.backgroundImage(for: .normal) !== picture else { return }
        button.setBackgroundImage(picture, for: .normal)
        button.setBackgroundImage(picture, for: .disabled)
    }
}
