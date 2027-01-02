import Foundation

/// The styled document follows the phone and tablet designs. Source mode
/// and code retain the mobile density from ADR 0228 before Dynamic Type.
struct MarkdownTypography: Equatable, Sendable {
    enum Family: String, Sendable { case system, serif }

    private static let density = CGFloat(MobileSettings().uiScale)
    static let bodySize: CGFloat = 17
    static let sizes = 15...23
    let family: Family
    let pointSize: Int

    init(family: Family = .system, pointSize: Int = Int(Self.bodySize)) {
        self.family = family
        self.pointSize = min(Self.sizes.upperBound, max(Self.sizes.lowerBound, pointSize))
    }

    func scaled(_ size: CGFloat) -> CGFloat {
        size * (CGFloat(pointSize) / Self.bodySize)
    }

    enum Element {
        case heading(Int, tablet: Bool)
        case code
        case source
    }

    func size(for element: Element) -> CGFloat {
        switch element {
        case .heading(let level, let tablet): scaled(Self.headingSize(level: level, tablet: tablet))
        case .code: scaled(Self.codeSize(source: false))
        case .source: Self.codeSize(source: true)
        }
    }

    static func codeSize(source: Bool) -> CGFloat {
        (source ? 15 : 14) * density
    }

    static func headingSize(level: Int, tablet: Bool) -> CGFloat {
        level == 1 ? (tablet ? 34 : 30.6) : 21
    }

    static func tracking(level: Int, tablet: Bool, accessibility: Bool) -> CGFloat {
        guard level == 0, !accessibility else { return 0 }
        return tablet ? -0.3 : -0.24
    }

    /// Keep tall fallback glyphs legible when the font exceeds the target height.
    static func minimumHeight(size: CGFloat, lineHeight: CGFloat, tablet: Bool, source: Bool) -> CGFloat {
        let factor: CGFloat = source ? 23.0 / 15 : (tablet ? 1.57 : 1.52)
        return max(lineHeight, size * factor)
    }
}
