import Foundation

/// Coordinates are relative to the text view's content, including scrolled bounds.
struct BlockJumpViewport {
    private let top: CGFloat
    private let height: CGFloat
    private let maximum: CGFloat

    init?(bounds: CGRect, contentHeight: CGFloat, top: CGFloat, bottom: CGFloat, keyboard: CGRect = .null) {
        let covered = keyboard.intersection(bounds)
        let overlap = covered.isEmpty ? 0 : bounds.maxY - covered.minY
        let height = bounds.height - top - max(bottom, overlap)
        guard height > 0 else { return nil }
        self.top = top
        self.height = height
        maximum = max(-top, contentHeight + bottom - bounds.height)
    }

    func offset(for block: CGRect) -> CGFloat {
        // An oversized block still needs a visible insertion point at its start.
        let origin = block.height > height ? block.minY - min(12, height / 10) : block.midY - height / 2
        return min(maximum, max(-top, origin - top))
    }

    /// Omit blank separators. Avoid measuring a distant endpoint in a huge block.
    static func span(from start: Int, until end: Int, in text: NSString) -> NSRange {
        let caret = NSRange(location: start, length: 0)
        guard end > start, end <= text.length, end - start <= 4096 else { return caret }
        let range = NSRange(location: start, length: end - start)
        let last = text.rangeOfCharacter(from: CharacterSet.whitespacesAndNewlines.inverted,
                                         options: .backwards, range: range)
        guard last.location != NSNotFound else { return caret }
        return NSRange(location: start, length: NSMaxRange(last) - start)
    }
}
