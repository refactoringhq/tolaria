import SwiftUI

struct SettingsLabel: View {
    let title: String
    let icon: String
    let tint: Color
    @ScaledMetric(relativeTo: .body) private var side = 29.0

    init(_ title: String, _ icon: String, _ tint: Color) {
        self.title = title
        self.icon = icon
        self.tint = tint
    }

    var body: some View {
        Label {
            Text(title).font(.body)
        } icon: {
            let size = min(side, 40)
            Text(verbatim: Phosphor.glyph(icon))
                .font(.custom("Phosphor-Fill", fixedSize: size * 0.7))
                .foregroundStyle(.white)
                .frame(width: size, height: size)
                .background(tint.gradient, in: RoundedRectangle(cornerRadius: size * 0.24, style: .continuous))
                .accessibilityHidden(true)
        }
        .frame(minHeight: 36)
    }
}
