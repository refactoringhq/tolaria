import SwiftUI

/// Keep the bundled Phosphor artwork out of the text hierarchy. The enclosing
/// control supplies its own accessible name and tint.
struct PhosphorMark: View {
    private let icon: Icon

    init(_ name: String, size: CGFloat = 21, filled: Bool = false) {
        icon = Icon(name: name, size: size, filled: filled)
    }

    var body: some View {
        icon
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
            .fixedSize()
            .accessibilityHidden(true)
    }

    private struct Icon: View {
        let name: String
        let filled: Bool
        @ScaledMetric private var size: CGFloat

        init(name: String, size: CGFloat, filled: Bool) {
            self.name = name
            self.filled = filled
            _size = ScaledMetric(wrappedValue: size, relativeTo: .body)
        }

        var body: some View {
            if name.count == 1, Phosphor.icons[name.lowercased()] == nil {
                Text(verbatim: name).font(.system(size: size))
            } else {
                Image(uiImage: .phosphorGlyph(name, size: size, filled: filled))
            }
        }
    }
}
