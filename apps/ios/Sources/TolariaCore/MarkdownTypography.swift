import Foundation

/// The styled document follows the phone and tablet designs. Source mode
/// and code retain the mobile density from ADR 0228 before Dynamic Type.
enum MarkdownTypography {
    private static let density = CGFloat(MobileSettings().uiScale)
    static let bodySize: CGFloat = 17

    static func codeSize(source: Bool) -> CGFloat {
        (source ? 15 : 14) * density
    }

    static func headingSize(level: Int, tablet: Bool) -> CGFloat {
        level == 1 ? (tablet ? 33 : 32) : 21
    }

    static func tracking(level: Int, tablet: Bool, accessibility: Bool) -> CGFloat {
        guard !accessibility else { return 0 }
        switch level {
        case 0: return tablet ? -0.3 : -0.24
        case 1: return tablet ? -1.3 : -1.1
        case 2: return tablet ? -0.5 : -0.6
        default: return 0
        }
    }

    /// Keep tall fallback glyphs legible when the font exceeds the target height.
    static func minimumHeight(size: CGFloat, lineHeight: CGFloat, tablet: Bool, source: Bool) -> CGFloat {
        let factor: CGFloat = source ? 23.0 / 15 : (tablet ? 1.57 : 1.52)
        return max(lineHeight, size * factor)
    }
}
