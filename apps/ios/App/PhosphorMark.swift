import SwiftUI

/// The app bundles the same Phosphor font for note types and toolbar actions.
/// Set an accessible label on the control instead of exposing a private-use glyph.
struct PhosphorMark: View {
    private let name: String
    private let size: CGFloat
    private let filled: Bool

    init(_ name: String, size: CGFloat = 21, filled: Bool = false) {
        self.name = name
        self.size = size
        self.filled = filled
    }

    var body: some View {
        Text(verbatim: Phosphor.glyph(name))
            .font(.custom(filled ? "Phosphor-Fill" : "Phosphor", size: size, relativeTo: .body))
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
            .fixedSize()
            .accessibilityHidden(true)
    }
}
