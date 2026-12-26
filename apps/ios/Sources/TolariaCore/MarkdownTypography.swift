import Foundation

/// Desktop editor metrics at the fixed mobile density from ADR 0228.
/// UIFontMetrics applies Dynamic Type after this baseline in both modes.
enum MarkdownTypography {
    private static let density = CGFloat(MobileSettings().uiScale)
    private static let desktopBodySize: CGFloat = 15
    static let bodySize = desktopBodySize * density

    static func codeSize(source: Bool) -> CGFloat {
        source ? bodySize : 14 * density
    }

    /// Keep the desktop's 23:15 line ratio without clipping a taller font.
    static func minimumHeight(size: CGFloat, lineHeight: CGFloat) -> CGFloat {
        max(lineHeight, size * 23 / desktopBodySize)
    }
}
