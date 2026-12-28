import SwiftUI

struct EditorPreview {
    let image: UIImage
    let rowBottoms: [CGFloat]
    let accessibilityLabel: String?
    private let code: CodePreview?

    init?(_ image: UIImage?, rows: [CGFloat] = [], code: CodePreview? = nil, label: String? = nil) {
        guard let image else { return nil }
        self.image = image
        accessibilityLabel = label
        rowBottoms = rows
        self.code = code
    }

    func initialOffset(for selection: NSRange, in item: EditorFormulas.Item, width: CGFloat) -> CGFloat {
        guard width < image.size.width, !rowBottoms.isEmpty, selection.length == 0,
              let index = item.cells.firstIndex(where: { ($0.location...NSMaxRange($0)).contains(selection.location) })
        else { return 0 }
        let columns = item.cells.count / rowBottoms.count
        guard columns > 0 else { return 0 }
        let edge = image.size.width * CGFloat(index % columns + 1) / CGFloat(columns)
        return max(0, edge - width)
    }

    /// The button covers the entire image, even when its scroll view is
    /// showing the rightmost columns. Touches are already in image space.
    @MainActor func selection(at point: CGPoint?, in item: EditorFormulas.Item) -> NSRange {
        guard let point else { return item.content }
        if let code {
            let offset = code.offset(at: point, cardHeight: image.size.height)
            return NSRange(location: item.content.location + offset, length: 0)
        }
        guard !rowBottoms.isEmpty, image.size.width > 0,
              let row = rowBottoms.firstIndex(where: { point.y < $0 }) else { return item.content }
        let columns = item.cells.count / rowBottoms.count
        guard columns > 0 else { return item.content }
        let column = Int(point.x / image.size.width * CGFloat(columns))
        let index = row * columns + min(columns - 1, max(0, column))
        return NSRange(location: NSMaxRange(item.cells[index]), length: 0)
    }
}

/// Record the actual row boundaries while drawing the snapshot. Wrapped
/// headings and multiline cells make equal-height hit targets unreliable.
struct PreviewRows: Layout {
    final class Measurements {
        var bottoms: [CGFloat] = []
    }

    let width: CGFloat
    let measurements = Measurements()

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let fit = ProposedViewSize(width: width, height: nil)
        let height = subviews.reduce(CGFloat.zero) { $0 + $1.sizeThatFits(fit).height }
        return CGSize(width: width, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let fit = ProposedViewSize(width: width, height: nil)
        var offset: CGFloat = 0
        measurements.bottoms = subviews.map { row in
            let origin = CGPoint(x: bounds.minX, y: bounds.minY + offset)
            row.place(at: origin, anchor: .topLeading, proposal: fit)
            offset += row.sizeThatFits(fit).height
            return offset
        }
    }
}
