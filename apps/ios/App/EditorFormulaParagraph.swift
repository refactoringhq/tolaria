import UIKit

private let formulaKey = NSAttributedString.Key("TolariaFormulaPreview")

// TextKit 2 asks for a display paragraph with the same UTF-16 length as the
// source. Only that temporary paragraph receives an attachment. The text view,
// clipboard, selection offsets, undo stack and vault keep the original LaTeX.
extension EditorSections {
    func continuesFormula(_ manager: NSTextContentManager, at offset: Int) -> Bool {
        guard let storage = (manager as? NSTextContentStorage)?.textStorage,
              offset > 0, offset < storage.length else { return false }
        guard let here = storage.attribute(formulaKey, at: offset, effectiveRange: nil) as? NSTextAttachment
        else { return false }
        let previous = storage.attribute(formulaKey, at: offset - 1, effectiveRange: nil)
        return here === (previous as? NSTextAttachment)
    }

    func textContentStorage(
        _ textContentStorage: NSTextContentStorage, textParagraphWith range: NSRange
    ) -> NSTextParagraph? {
        guard let storage = textContentStorage.textStorage, NSMaxRange(range) <= storage.length else { return nil }
        var result: NSMutableAttributedString?
        storage.enumerateAttribute(formulaKey, in: range) { value, span, _ in
            guard let image = value as? NSTextAttachment, span.length >= 2 else { return }
            if result == nil {
                result = NSMutableAttributedString(attributedString: storage.attributedSubstring(from: range))
            }
            var end = NSMaxRange(span)
            if let last = (storage.string as NSString).substring(with: span).last, last.isNewline {
                end -= last.utf16.count
            }
            guard end > span.location else { return }
            let local = NSRange(location: span.location - range.location, length: end - span.location)
            let replacement = "\u{fffc}" + String(repeating: "\u{2060}", count: local.length - 1)
            result?.replaceCharacters(in: local, with: replacement)
            let start = NSRange(location: local.location, length: 1)
            result?.addAttribute(.attachment, value: image, range: start)
        }
        guard let result else { return nil }
        return NSTextParagraph(attributedString: result)
    }
}

extension EditorFormulas {
    func decorate(_ storage: NSTextStorage, range: NSRange, font: UIFont) {
        for item in items where NSIntersectionRange(item.span, range).length > 0 {
            guard !editing.contains(item.index), let image = images[item.key]?.image else { continue }
            if let kind = item.key.block, let style {
                let size = Self.projection(image, width: style.width, kind: kind)
                reserveBlock(item.span, in: storage, height: size.height)
                continue
            }
            let attachment = NSTextAttachment()
            attachment.image = image
            attachment.accessibilityLabel = item.key.source
            let display = item.key.display && isStandalone(item.span, in: storage.string as NSString)
            let bounds = equationBounds(image, font: font, display: display)
            attachment.bounds = bounds
            if display {
                let paragraph = NSMutableParagraphStyle()
                paragraph.alignment = .center
                // TextKit lays out the source line, even for an attachment taller than its font.
                let padding = (max(44, bounds.height) - font.lineHeight) / 2 + 3
                paragraph.paragraphSpacingBefore = max(6, padding)
                paragraph.paragraphSpacing = paragraph.paragraphSpacingBefore
                storage.addAttribute(.paragraphStyle, value: paragraph, range: item.span)
            }
            storage.removeAttribute(.backgroundColor, range: item.span)
            storage.addAttribute(formulaKey, value: attachment, range: item.span)
        }
    }

    private func isStandalone(_ span: NSRange, in text: NSString) -> Bool {
        let line = text.lineRange(for: span)
        let before = text.substring(with: NSRange(line.location..<span.location))
        let after = text.substring(with: NSRange(NSMaxRange(span)..<NSMaxRange(line)))
        return before.allSatisfy(\.isWhitespace) && after.allSatisfy(\.isWhitespace)
    }

    private func equationBounds(_ image: UIImage, font: UIFont, display: Bool) -> CGRect {
        let ratio = image.size.width / max(image.size.height, 1)
        // Use the reader's natural math size at default text size. Scale the
        // entire layout with Dynamic Type, including the space for fractions.
        let scale = font.pointSize / MarkdownTypography.bodySize
        let preferred = display ? min(image.size.height * scale, font.lineHeight * 6) : font.lineHeight * 1.25
        let width = display ? max(1, (style?.width ?? 210) - 2) : 210
        let height = min(width / ratio, preferred)
        return CGRect(x: 0, y: (font.capHeight - height) / 2, width: height * ratio, height: height)
    }

    // On a line of its own, firstRect can be empty, and the caret only covers
    // the left part of the formula. Use the actual attachment for the hit area.
    func displayTarget(_ item: Item, in storage: NSTextStorage, caret: CGRect) -> CGRect? {
        let location = item.span.location
        guard item.key.display, location < storage.length,
              let attachment = storage.attribute(formulaKey, at: location, effectiveRange: nil) as? NSTextAttachment,
              let style = storage.attribute(.paragraphStyle, at: location, effectiveRange: nil) as? NSParagraphStyle,
              style.alignment == .center else { return nil }
        let bounds = attachment.bounds
        let width = max(44, bounds.width)
        let height = max(44, bounds.height)
        return CGRect(x: caret.minX + (bounds.width - width) / 2, y: caret.midY - height / 2,
                      width: width, height: height)
    }

    // Keep every physical paragraph in TextKit. Filtering out a growing table's
    // middle lines invalidates UIKit's temporary spelling and grammar ranges.
    private func reserveBlock(_ span: NSRange, in storage: NSTextStorage, height: CGFloat) {
        let collapsed = NSMutableParagraphStyle()
        collapsed.maximumLineHeight = 0.1
        let tiny = UIFont.systemFont(ofSize: 0.1)
        let text = storage.string as NSString
        let first = text.lineRange(for: NSRange(location: span.location, length: 0))
        let last = text.lineRange(for: NSRange(location: NSMaxRange(span) - 1, length: 1))
        storage.setAttributes([.font: tiny, .foregroundColor: UIColor.clear, .paragraphStyle: collapsed], range: span)
        // Keep the remaining lines and their spelling marks inside the preview.
        // Leave the same total space for the next visible paragraph.
        let gap = first == last ? height + 5 : (height + 5) / 2
        let edge = NSMutableParagraphStyle()
        edge.maximumLineHeight = 0.1
        edge.paragraphSpacing = gap
        for line in [first, last] {
            storage.addAttribute(.paragraphStyle, value: edge, range: NSIntersectionRange(span, line))
        }
    }

    // The existing offline renderer has twelve points of padding. Retain two
    // around the glyphs to avoid clipping accents and descenders.
    static func trim(_ image: UIImage, dark: Bool) -> UIImage? {
        guard let pixels = image.cgImage else { return nil }
        let inset = 10 * image.scale
        let bounds = CGRect(x: 0, y: 0, width: pixels.width, height: pixels.height)
        guard let trimmed = pixels.cropping(to: bounds.insetBy(dx: inset, dy: inset)) else { return nil }
        let scale = min(1, 720 / CGFloat(trimmed.width), 300 / CGFloat(trimmed.height))
        let width = max(1, Int(CGFloat(trimmed.width) * scale))
        let height = max(1, Int(CGFloat(trimmed.height) * scale))
        guard let mask = mask(trimmed, width: width, height: height) else { return nil }
        let format = UIGraphicsImageRendererFormat()
        // Preserve the renderer's point dimensions when downsampling the mask.
        format.scale = image.scale * scale
        let size = CGSize(width: CGFloat(width) / format.scale, height: CGFloat(height) / format.scale)
        return UIGraphicsImageRenderer(size: size, format: format).image { context in
            let box = CGRect(origin: .zero, size: size)
            context.cgContext.translateBy(x: 0, y: size.height)
            context.cgContext.scaleBy(x: 1, y: -1)
            context.cgContext.clip(to: box, mask: mask)
            (dark ? UIColor.white : UIColor.black).setFill()
            context.fill(box)
        }
    }

    // Render once against white, then use the glyphs as a mask over the editor background.
    private static func mask(_ image: CGImage, width: Int, height: Int) -> CGImage? {
        guard let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8,
                                      bytesPerRow: width, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0)
        else { return nil }
        context.interpolationQuality = .high
        context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
        guard let data = context.makeImage()?.dataProvider else { return nil }
        return CGImage(maskWidth: width, height: height, bitsPerComponent: 8, bitsPerPixel: 8,
                       bytesPerRow: width, provider: data, decode: nil, shouldInterpolate: true)
    }
}
