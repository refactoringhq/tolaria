import CoreText
import Foundation

/// Core Text draws only local glyphs and explicitly supplied raster images.
final class NativePDF {
    enum Paper: String, CaseIterable, Hashable, Sendable {
        case isoA4
        case letter

        var width: CGFloat { self == .isoA4 ? 595 : 612 }
        var height: CGFloat { self == .isoA4 ? 842 : 792 }
        var maximumImageHeight: CGFloat { self == .isoA4 ? 510 : 460 }
    }

    private static let margin: CGFloat = 52
    private let paper: Paper
    private let output = NSMutableData()
    private let context: CGContext
    private var cursor: CGFloat
    private var number = 1

    private var printable: CGFloat { paper.width - Self.margin * 2 }

    init(title: String, paper: Paper = .isoA4) throws {
        self.paper = paper
        cursor = paper.height - Self.margin
        var box = CGRect(x: 0, y: 0, width: paper.width, height: paper.height)
        let metadata: [CFString: Any] = [kCGPDFContextTitle: title]
        guard let consumer = CGDataConsumer(data: output),
              let document = CGContext(consumer: consumer, mediaBox: &box, metadata as CFDictionary) else {
            throw CocoaError(.fileWriteUnknown)
        }
        context = document
        context.beginPDFPage(nil)
    }

    func draw(_ line: ExportLine) throws {
        if line.style == .rule {
            advance(16)
            context.setFillColor(PDFInk.divider)
            context.fill(CGRect(x: Self.margin, y: cursor + 8, width: printable, height: 1))
            return
        }
        guard !line.text.isEmpty else {
            cursor -= line.style == .code ? 15 : 7
            return
        }
        try drawText(line)
    }

    private func drawText(_ line: ExportLine) throws {
        let text = PDFInk.styled(line)
        let typesetter = CTTypesetterCreateWithAttributedString(text)
        var offset = 0
        if case .heading = line.style { cursor -= 8 }
        while offset < text.length {
            try Task.checkCancellation()
            let capacity = printable - line.indent * 2
            let count = CTTypesetterSuggestLineBreak(typesetter, offset, capacity)
            guard count > 0 else { throw CocoaError(.fileWriteUnknown) }
            let run = CTTypesetterCreateLine(typesetter, CFRange(location: offset, length: count))
            paint(run, line: line)
            offset += count
        }
        if line.style != .code { cursor -= 3 }
    }

    func picture(_ image: CGImage) {
        let scale = min(printable / CGFloat(image.width), paper.maximumImageHeight / CGFloat(image.height), 1)
        let size = CGSize(width: CGFloat(image.width) * scale, height: CGFloat(image.height) * scale)
        advance(size.height + 16)
        let left = (paper.width - size.width) / 2
        context.draw(image, in: CGRect(origin: CGPoint(x: left, y: cursor + 8), size: size))
    }

    func finish() -> Data {
        footer()
        context.endPDFPage()
        context.closePDF()
        return output as Data
    }

    private func advance(_ amount: CGFloat) {
        if cursor - amount < Self.margin {
            footer()
            context.endPDFPage()
            context.beginPDFPage(nil)
            number += 1
            cursor = paper.height - Self.margin
        }
        cursor -= amount
    }

    private func paint(_ run: CTLine, line: ExportLine) {
        let height = line.size * 1.5
        advance(height)
        if line.style == .quote {
            context.setFillColor(PDFInk.accent)
            context.fill(CGRect(x: Self.margin, y: cursor, width: 2, height: height))
        } else if line.style == .code {
            context.setFillColor(PDFInk.paper)
            context.fill(CGRect(x: Self.margin, y: cursor, width: printable, height: height))
        }
        context.textPosition = CGPoint(x: Self.margin + line.indent, y: cursor + line.size * 0.32)
        PDFDecorations.draw(run, in: context)
    }

    private func footer() {
        let label = ExportLine(text: String(number), style: .caption)
        let run = CTLineCreateWithAttributedString(PDFInk.styled(label))
        let width = CGFloat(CTLineGetTypographicBounds(run, nil, nil, nil))
        context.textPosition = CGPoint(x: (paper.width - width) / 2, y: 26)
        CTLineDraw(run, context)
    }
}

private enum PDFInk {
    static let accent = CGColor(red: 0.12, green: 0.31, blue: 0.70, alpha: 1)
    static let divider = CGColor(gray: 0.8, alpha: 1)
    static let paper = CGColor(gray: 0.96, alpha: 1)
    static let dark = CGColor(gray: 0.11, alpha: 1)
    static let secondary = CGColor(gray: 0.35, alpha: 1)
    private typealias Traits = [NSAttributedString.Key: Any]

    static func styled(_ line: ExportLine) -> NSAttributedString {
        let base = attributes(font: face(line.style), size: line.size, color: color(line.style))
        let text = NSMutableAttributedString(string: line.text, attributes: base)
        if line.style == .code { return text }
        // Apply parent and child traits against the same source revision.
        // Remove punctuation only after all of the ranges have been used.
        var hidden = IndexSet()
        for token in MarkdownSyntax.tokens(in: line.text) {
            guard let traits = inline(token.kind, size: line.size) else { continue }
            text.addAttributes(traits, range: token.content)
            hidden.insert(integersIn: token.range.location..<token.content.location)
            hidden.insert(integersIn: NSMaxRange(token.content)..<NSMaxRange(token.range))
        }
        for range in hidden.rangeView.reversed() { text.deleteCharacters(in: NSRange(range)) }
        return text
    }

    private static func face(_ style: ExportLine.Style) -> String {
        switch style {
        case .heading: "Helvetica-Bold"
        case .code: "Menlo-Regular"
        case .quote: "Helvetica-Oblique"
        default: "Helvetica"
        }
    }

    private static func color(_ style: ExportLine.Style) -> CGColor {
        style == .caption || style == .quote ? secondary : dark
    }

    private static func inline(_ kind: MarkdownToken.Kind, size: CGFloat) -> Traits? {
        switch kind {
        case .bold: attributes(font: "Helvetica-Bold", size: size)
        case .italic: attributes(font: "Helvetica-Oblique", size: size)
        case .boldItalic: attributes(font: "Helvetica-BoldOblique", size: size)
        case .code: attributes(font: "Menlo-Regular", size: size * 0.9)
        case .link: attributes(font: "Helvetica", size: size, color: accent)
        case .highlight: [PDFDecorations.highlight: true]
        case .strike: [PDFDecorations.strike: true]
        default: nil
        }
    }

    private static func attributes(font: String, size: CGFloat, color: CGColor = dark) -> Traits {
        [
            NSAttributedString.Key(kCTFontAttributeName as String): CTFontCreateWithName(font as CFString, size, nil),
            NSAttributedString.Key(kCTForegroundColorAttributeName as String): color
        ]
    }
}
