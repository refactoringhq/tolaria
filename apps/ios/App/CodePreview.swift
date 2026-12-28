import UIKit

/// Draw and hit-test the exact same text, including indentation, blank lines
/// and the original line endings. Offsets stay relative to the live code body
/// so identical previews in different parts of a note can share this layout.
struct CodePreview {
    static let inset: CGFloat = 12

    private let text: NSAttributedString
    let size: CGSize

    @MainActor static func render(
        _ source: String, body: NSRange, style: BlockPreviewStyle
    ) -> (selection: CodePreview, image: UIImage)? {
        var content = (source as NSString).substring(with: body)
        if content.last?.isNewline == true { content.removeLast() }
        let traits = UITraitCollection(userInterfaceStyle: style.dark ? .dark : .light)
        let font = UIFont.monospacedSystemFont(ofSize: 15 * style.scale, weight: .regular)
        let text = NSAttributedString(string: content, attributes: [
            .font: font, .foregroundColor: UIColor.label.resolvedColor(with: traits)
        ])
        let width = style.width - Self.inset * 2
        let layout = Layout(text, width: width)
        let height = ceil(max(font.lineHeight, layout.height))
        guard height <= 4000, width * height <= 2_000_000 else { return nil }
        let size = CGSize(width: width, height: height)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 2
        let image = UIGraphicsImageRenderer(size: size, format: format).image { _ in
            layout.draw()
        }
        return (CodePreview(text: text, size: size), image)
    }

    @MainActor func offset(at point: CGPoint, cardHeight: CGFloat) -> Int {
        let vertical = point.y - (cardHeight - size.height - Self.inset)
        guard vertical >= 0, text.length > 0 else { return 0 }
        guard vertical < size.height else { return text.length }
        let layout = Layout(text, width: size.width)
        return layout.insertion(at: CGPoint(x: point.x - Self.inset, y: vertical))
    }

    @MainActor private struct Layout {
        let storage: NSTextStorage
        let manager = NSLayoutManager()
        let container: NSTextContainer

        init(_ text: NSAttributedString, width: CGFloat) {
            storage = NSTextStorage(attributedString: text)
            container = NSTextContainer(size: CGSize(width: width, height: .greatestFiniteMagnitude))
            container.lineFragmentPadding = 0
            manager.addTextContainer(container)
            storage.addLayoutManager(manager)
            manager.ensureLayout(for: container)
        }

        var height: CGFloat {
            max(manager.usedRect(for: container).maxY, manager.extraLineFragmentRect.maxY)
        }

        func draw() {
            manager.drawGlyphs(forGlyphRange: manager.glyphRange(for: container), at: .zero)
        }

        func insertion(at point: CGPoint) -> Int {
            var fraction: CGFloat = 0
            let index = manager.characterIndex(for: point, in: container,
                                               fractionOfDistanceBetweenInsertionPoints: &fraction)
            guard index < storage.length else { return storage.length }
            let source = storage.string as NSString
            let cluster = source.rangeOfComposedCharacterSequence(at: index)
            if source.substring(with: cluster).first?.isNewline == true { return cluster.location }
            return fraction < 0.5 ? cluster.location : NSMaxRange(cluster)
        }
    }
}
