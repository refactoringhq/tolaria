import SwiftUI

struct SettingsLabel: View {
    let title: String
    let icon: String
    let tint: Color
    @ScaledMetric(relativeTo: .body) private var side = 27.0
    @Environment(\.legibilityWeight) private var legibility

    init(_ title: String, _ icon: String, _ tint: Color) {
        self.title = title
        self.icon = icon
        self.tint = tint
    }

    var body: some View {
        HStack(spacing: 10) {
            let size = min(side, 40)
            Text(verbatim: Phosphor.glyph(icon))
                .font(.custom("Phosphor-Fill", fixedSize: size * 0.7))
                .foregroundStyle(.white)
                .frame(width: size, height: size)
                .background(tint, in: RoundedRectangle(cornerRadius: size * 0.24, style: .continuous))
                .accessibilityHidden(true)
            let points: CGFloat = UIDevice.current.userInterfaceIdiom == .pad ? 15 : 16
            Text(title)
                .font(.custom(legibility == .bold ? "InterVariable-TextSemiBold" : "InterVariable-Text",
                              size: points, relativeTo: .body))
        }
        .frame(minHeight: 29)
    }
}
