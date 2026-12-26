import SwiftUI

/// The app bundles the same Phosphor font for note types and toolbar actions.
/// Set an accessible label on the control instead of exposing a private-use glyph.
struct PhosphorMark: View {
    private let name: String
    private let size: CGFloat

    init(_ name: String, size: CGFloat = 21) {
        self.name = name
        self.size = size
    }

    var body: some View {
        Text(verbatim: Phosphor.glyph(name))
            .font(.custom("Phosphor", size: size, relativeTo: .body))
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
            .fixedSize()
            .accessibilityHidden(true)
    }
}
