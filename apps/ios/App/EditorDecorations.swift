import UIKit

/// Desktop uses a 24-point marker column with 8 points before and 6 after at 15-point text.
struct ListMarkerLayout {
    // Separate successive list items without changing the leading of wrapped text.
    static let itemSpacing: CGFloat = 6

    let column: CGFloat
    let gap: CGFloat
    let leading: CGFloat

    init(fontSize: CGFloat, columns: Int) {
        let unit = min(fontSize / 15, 2)
        column = 24 * unit
        gap = 6 * unit
        let indent = (8 + CGFloat(columns) * 12) * unit
        leading = min(indent, 120 - column - gap)
    }
}

extension MarkdownListIndent.Bullet {
    /// Using the same geometry in both modes prevents the square from rendering as emoji.
    func path(in box: CGRect, fontSize: CGFloat) -> UIBezierPath {
        let path = UIBezierPath()
        let size = fontSize * 0.4
        let dot = CGRect(x: box.midX - size / 2, y: box.midY - size / 2, width: size, height: size)
        switch self {
        case .disc: path.append(UIBezierPath(ovalIn: dot))
        case .ring:
            path.append(UIBezierPath(ovalIn: dot))
            path.append(UIBezierPath(ovalIn: dot.insetBy(dx: size / 6, dy: size / 6)).reversing())
        case .square: path.append(UIBezierPath(rect: dot))
        }
        return path
    }
}

struct EditorDecoration {
    let range: NSRange

    private enum Shape {
        case bullet(MarkdownListIndent.Bullet)
        case quote(end: Int)
        case rule
    }

    private let shape: Shape

    init?(_ token: MarkdownToken, in text: NSString) {
        switch token.kind {
        case .marker:
            guard token.range.length == 1, "-*+".contains(text.substring(with: token.range)) else { return nil }
            let start = text.lineRange(for: token.range).location
            let prefix = text.substring(with: NSRange(location: start, length: token.range.location - start))
            shape = .bullet(MarkdownListIndent(prefix).bullet)
        case .quote:
            var end = 0
            text.getLineStart(nil, end: nil, contentsEnd: &end, for: token.range)
            shape = .quote(end: end)
        case .rule: shape = .rule
        default: return nil
        }
        range = token.range
    }

    var extent: ClosedRange<Int> {
        if case .quote(let end) = shape { return range.location...end }
        return range.location...range.location
    }

    @MainActor
    func bounds(in input: MarkdownTextInput) -> CGRect? {
        guard let span = input.textRange(for: range) else { return nil }
        var box = input.firstRect(for: span)
        if case .bullet = shape { box.origin.y += input.taskBaselineAdjustment }
        if case .quote(let end) = shape,
           let last = input.position(from: input.beginningOfDocument, offset: end) {
            let bottom = input.caretRect(for: last).maxY
            box.size.height = max(box.height, bottom - box.minY)
        }
        return box
    }

    struct Paths {
        let marks = UIBezierPath()
        let dividers = UIBezierPath()
        let width: CGFloat
        let fontSize: CGFloat
    }

    func draw(in box: CGRect, on paths: Paths) {
        switch shape {
        case .bullet(let bullet):
            paths.marks.append(bullet.path(in: box, fontSize: paths.fontSize))
        case .quote:
            let bar = CGRect(x: box.midX - 1.5, y: box.minY, width: 3, height: box.height)
            paths.marks.append(UIBezierPath(roundedRect: bar, cornerRadius: 1.5))
        case .rule:
            let rule = CGRect(x: box.minX, y: box.midY, width: paths.width, height: 1)
            paths.dividers.append(UIBezierPath(rect: rule))
        }
    }
}

/// Draw over the actual TextKit positions, leaving Markdown and undo ranges untouched.
@MainActor
final class EditorDecorations {
    private let marks = CAShapeLayer()
    private let dividers = CAShapeLayer()
    private var items = [EditorDecoration]()
    private var fontSize = MarkdownTypography.bodySize
    var needsLayout: Bool { !items.isEmpty || marks.superlayer != nil || dividers.superlayer != nil }

    func update(_ tokens: [MarkdownToken], in text: NSString, fontSize: CGFloat) {
        self.fontSize = fontSize
        items = tokens.compactMap { EditorDecoration($0, in: text) }
    }

    func layout(in input: MarkdownTextInput, visible: ClosedRange<Int>) {
        let inset = input.textContainerInset
        let width = max(0, input.bounds.width - inset.left - inset.right)
        let paths = EditorDecoration.Paths(width: width, fontSize: fontSize)
        for item in items where visible.overlaps(item.extent) {
            guard !input.sections.contains(item.range.location),
                  let box = item.bounds(in: input) else { continue }
            if box.intersects(input.bounds) {
                item.draw(in: box, on: paths)
            }
        }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        display(paths.marks, on: marks, color: .systemBlue, in: input)
        display(paths.dividers, on: dividers, color: .secondaryLabel, in: input)
        CATransaction.commit()
    }

    private func display(_ path: UIBezierPath, on layer: CAShapeLayer, color: UIColor, in input: UITextView) {
        guard !path.isEmpty else { layer.removeFromSuperlayer(); return }
        if layer.superlayer == nil { input.layer.addSublayer(layer) }
        layer.fillColor = color.resolvedColor(with: input.traitCollection).cgColor
        layer.path = path.cgPath
    }
}
