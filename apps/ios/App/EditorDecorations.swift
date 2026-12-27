import UIKit

struct EditorDecoration {
    let range: NSRange
    let kind: MarkdownToken.Kind

    init?(_ token: MarkdownToken, in text: NSString) {
        switch token.kind {
        case .marker:
            guard token.range.length == 1, "-*+".contains(text.substring(with: token.range)) else { return nil }
        case .quote, .rule: break
        default: return nil
        }
        range = token.range
        kind = token.kind
    }

    func draw(on path: UIBezierPath, in box: CGRect, width: CGFloat) {
        switch kind {
        case .marker:
            let size = max(4, box.height * 0.22)
            let dot = CGRect(x: box.midX - size / 2, y: box.midY - size / 2, width: size, height: size)
            path.append(UIBezierPath(ovalIn: dot))
        case .quote:
            let bar = CGRect(x: box.midX - 1.5, y: box.minY, width: 3, height: box.height)
            path.append(UIBezierPath(roundedRect: bar, cornerRadius: 1.5))
        default:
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
        for item in items where visible.contains(item.range.location) {
            guard !input.sections.contains(item.range.location),
                  let range = input.textRange(for: item.range) else { continue }
            let box = input.firstRect(for: range)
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
