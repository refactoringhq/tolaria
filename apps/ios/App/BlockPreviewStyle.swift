import SwiftUI

/// The bitmap is only a TextKit display surface. Vault storage and selection
/// continue to use offsets in the original, unmodified Markdown.
enum BlockPreviewKind: String {
    case table, code, mermaid, whiteboard

    init?(_ source: MarkdownSourceBlock) {
        switch source.kind {
        case .code: self = .code
        case .math: return nil
        case .mermaid: self = .mermaid
        case .whiteboard: self = .whiteboard
        }
    }
}

struct BlockPreviewStyle: Equatable {
    let width: CGFloat
    let dark: Bool
    let category: UIContentSizeCategory

    @MainActor init(_ input: MarkdownTextInput) {
        let inset = input.textContainerInset
        width = floor(input.bounds.width - inset.left - inset.right)
        dark = input.traitCollection.userInterfaceStyle == .dark
        category = input.traitCollection.preferredContentSizeCategory
    }

    var scale: CGFloat {
        let traits = UITraitCollection(preferredContentSizeCategory: category)
        return UIFont.preferredFont(forTextStyle: .body, compatibleWith: traits).pointSize / 17
    }

    @MainActor func render(_ kind: BlockPreviewKind, source: String) async -> EditorPreview? {
        guard width >= 80, source.utf8.count <= 64_000 else { return nil }
        let document = MarkdownBlocks(source)
        if let table = document.tables.first { return grid(table) }
        guard let block = document.sources.first else { return nil }
        switch kind {
        case .mermaid:
            let request = PreviewRequest(kind: .mermaid, source: block.content, dark: dark)
            if let image = await PreviewRenderer.image(for: request) { return EditorPreview(image) }
        case .whiteboard:
            if let preview = board(block.content) { return EditorPreview(preview) }
        default: break
        }
        return literal(block, source: source)
    }

    @MainActor private func board(_ source: String) -> UIImage? {
        if let drawing = WhiteboardSnapshot(source).flatMap(WhiteboardDrawing.init) {
            return snapshot(WhiteboardCanvas(drawing: drawing).frame(width: width))
        }
        guard source.trimmingCharacters(in: .whitespacesAndNewlines) == "{}" else { return nil }
        let empty = VStack(spacing: 8) {
            PhosphorMark("chalkboard", size: 32)
            Text(tr("editor.formatting.whiteboard")).font(.system(size: 14 * scale, weight: .medium))
        }
        .foregroundStyle(.secondary)
        .frame(width: width, height: 128)
        .background(Color(uiColor: .secondarySystemBackground), in: RoundedRectangle(cornerRadius: 10))
        return snapshot(empty)
    }

    @MainActor private func literal(_ block: MarkdownSourceBlock, source: String) -> EditorPreview? {
        guard let code = CodePreview.render(source, body: block.bodyRange, style: self) else { return nil }
        let language = block.language.isEmpty ? tr("editor.formatting.codeBlock") : block.language
        let card = VStack(alignment: .leading, spacing: 9) {
            HStack(spacing: 5) {
                PhosphorMark("code-block", size: 15)
                Text(verbatim: language).font(.system(size: 12 * scale, weight: .medium))
            }
            .foregroundStyle(.secondary)
            Image(uiImage: code.image)
        }
        .padding(CodePreview.inset)
        .frame(width: width, alignment: .leading)
        .background(Color(uiColor: .secondarySystemBackground), in: RoundedRectangle(cornerRadius: 10))
        return EditorPreview(snapshot(card), code: code.selection)
    }

    @MainActor private func grid(_ table: MarkdownTable) -> EditorPreview? {
        guard table.columnCount <= 24, table.rowCount * table.columnCount <= 600 else { return nil }
        let columns = CGFloat(table.columnCount)
        let column = max(floor(width / columns), ceil(96 * scale))
        let layout = PreviewRows(width: column * columns)
        let rows = layout {
            ForEach(0..<table.rowCount, id: \.self) { row in
                VStack(spacing: 0) {
                    HStack(alignment: .top, spacing: 0) {
                        ForEach(0..<table.columnCount, id: \.self) { index in
                            cell(table[row, index], header: row == 0, alignment: table.alignments[index])
                                .frame(width: column)
                        }
                    }
                    .background(row == 0 ? Color.secondary.opacity(0.13) : Color.clear)
                    if row + 1 < table.rowCount { Divider() }
                }
            }
        }
        .frame(width: column * columns)
        .clipShape(RoundedRectangle(cornerRadius: 9))
        .overlay { RoundedRectangle(cornerRadius: 9).strokeBorder(.quaternary) }
        let image = snapshot(rows)
        return EditorPreview(image, rows: layout.measurements.bottoms)
    }

    @MainActor private func cell(
        _ text: String, header: Bool, alignment: MarkdownTable.Alignment
    ) -> some View {
        let (target, edge): (TextAlignment, Alignment) = switch alignment {
        case .natural, .left: (.leading, .leading)
        case .right: (.trailing, .trailing)
        case .center: (.center, .center)
        }
        let options = AttributedString.MarkdownParsingOptions(interpretedSyntax: .inlineOnlyPreservingWhitespace)
        let value = (try? AttributedString(markdown: text, options: options)) ?? AttributedString(text)
        return Text(value)
            .font(.system(size: 15 * scale, weight: header ? .semibold : .regular))
            .multilineTextAlignment(target)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 10)
            .padding(.vertical, 9)
            .frame(maxWidth: .infinity, alignment: edge)
    }

    @MainActor private func snapshot<Content: View>(_ view: Content) -> UIImage? {
        let content = view.environment(\.colorScheme, dark ? .dark : .light)
        let renderer = ImageRenderer(content: content)
        renderer.scale = 2
        var result: UIImage?
        renderer.render { size, draw in
            guard size.width > 0, size.height > 0, size.height <= 4000,
                  size.width * size.height <= 2_000_000 else { return }
            let format = UIGraphicsImageRendererFormat()
            format.scale = 2
            result = UIGraphicsImageRenderer(size: size, format: format).image { context in
                context.cgContext.translateBy(x: 0, y: size.height)
                context.cgContext.scaleBy(x: 1, y: -1)
                draw(context.cgContext)
            }
        }
        return result
    }
}
