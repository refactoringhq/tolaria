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

/// Keep the system Form, including its Dynamic Type and accessibility behavior.
struct SettingsHeading: View {
    let title: String

    init(_ title: String) { self.title = title }

    var body: some View {
        let tablet = UIDevice.current.userInterfaceIdiom == .pad
        Text(title)
            .font(tablet ? .body.weight(.semibold) : .subheadline)
            .foregroundStyle(tablet ? Color.primary : .secondary)
            .textCase(nil)
    }
}

extension View {
    func settingsRows() -> some View {
        listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))
    }
}
