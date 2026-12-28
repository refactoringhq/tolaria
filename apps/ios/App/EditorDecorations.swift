import UIKit

extension MarkdownListIndent.Bullet {
    /// Using the same geometry in both modes prevents the square from rendering as emoji.
    func path(in box: CGRect) -> UIBezierPath {
        let path = UIBezierPath()
        let size = max(4, box.height * 0.22)
        let dot = CGRect(x: box.midX - size / 2, y: box.midY - size / 2, width: size, height: size)
        switch self {
        case .disc: path.append(UIBezierPath(ovalIn: dot))
        case .ring:
            path.append(UIBezierPath(ovalIn: dot))
            path.append(UIBezierPath(ovalIn: dot.insetBy(dx: 1, dy: 1)).reversing())
        case .square: path.append(UIBezierPath(rect: dot.insetBy(dx: 0.5, dy: 0.5)))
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

    func draw(on path: UIBezierPath, in box: CGRect, width: CGFloat) {
        switch shape {
        case .bullet(let bullet):
            path.append(bullet.path(in: box))
        case .quote:
            let bar = CGRect(x: box.midX - 1.5, y: box.minY, width: 3, height: box.height)
            path.append(UIBezierPath(roundedRect: bar, cornerRadius: 1.5))
        case .rule:
            path.append(UIBezierPath(rect: CGRect(x: box.minX, y: box.midY, width: width, height: 1)))
        }
    }
}

/// Draw over the actual TextKit positions, leaving Markdown and undo ranges untouched.
@MainActor
final class EditorDecorations {
    private let marks = CAShapeLayer()
    private var items = [EditorDecoration]()
    var needsLayout: Bool { !items.isEmpty || marks.superlayer != nil }

    func update(_ tokens: [MarkdownToken], in text: NSString) {
        items = tokens.compactMap { EditorDecoration($0, in: text) }
    }

    func layout(in input: MarkdownTextInput, visible: ClosedRange<Int>) {
        guard !items.isEmpty else { marks.removeFromSuperlayer(); return }
        let path = UIBezierPath()
        let inset = input.textContainerInset
        let width = max(0, input.bounds.width - inset.left - inset.right)
        for item in items where visible.overlaps(item.extent) {
            guard !input.sections.contains(item.range.location),
                  let box = item.bounds(in: input) else { continue }
            if box.intersects(input.bounds) { item.draw(on: path, in: box, width: width) }
        }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        if marks.superlayer == nil { input.layer.addSublayer(marks) }
        marks.fillColor = UIColor.secondaryLabel.resolvedColor(with: input.traitCollection).cgColor
        marks.path = path.cgPath
        CATransaction.commit()
    }
}
