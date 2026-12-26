import CoreText
import Foundation

/// Core Text lays out each run, including bidirectional text and wrapped
/// lines. Paint the background before the glyphs and the line above them.
struct PDFDecorations {
    static let highlight = NSAttributedString.Key("Tolaria.Highlight")
    static let strike = NSAttributedString.Key("Tolaria.Strike")
    private static let yellow = CGColor(red: 1, green: 0.94, blue: 0.55, alpha: 1)
    private let box: CGRect
    private let baseline: CGFloat
    private let ascent: CGFloat
    private let marked: Bool
    private let crossed: Bool

    private init?(_ run: CTRun, origin: CGPoint) {
        let attributes = CTRunGetAttributes(run) as NSDictionary
        marked = attributes[Self.highlight.rawValue] != nil
        crossed = attributes[Self.strike.rawValue] != nil
        guard marked || crossed, CTRunGetGlyphCount(run) > 0 else { return nil }
        var offset = CGPoint.zero
        CTRunGetPositions(run, CFRange(location: 0, length: 1), &offset)
        var top: CGFloat = 0
        var bottom: CGFloat = 0
        let width = CTRunGetTypographicBounds(run, CFRange(location: 0, length: 0), &top, &bottom, nil)
        baseline = origin.y + offset.y
        ascent = top
        box = CGRect(x: origin.x + offset.x, y: baseline - bottom, width: width, height: top + bottom)
    }

    static func draw(_ line: CTLine, in context: CGContext) {
        let runs = CTLineGetGlyphRuns(line) as NSArray as? [CTRun] ?? []
        let origin = context.textPosition
        let decorations = runs.compactMap { PDFDecorations($0, origin: origin) }
        context.saveGState()
        context.setFillColor(yellow)
        for item in decorations where item.marked { context.fill(item.box) }
        context.restoreGState()
        CTLineDraw(line, context)
        context.saveGState()
        context.setFillColor(gray: 0.11, alpha: 1)
        for item in decorations where item.crossed {
            context.fill(item.strikeRect)
        }
        context.restoreGState()
    }

    private var strikeRect: CGRect {
        let weight = max(0.7, ascent / 15)
        return CGRect(x: box.minX, y: baseline + ascent * 0.30, width: box.width, height: weight)
    }
}
