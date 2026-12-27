import SwiftUI

struct ToolbarCapsule<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        HStack(spacing: 0) { content }
            .buttonStyle(.plain)
            .accessibilityElement(children: .contain)
            .fixedSize()
            .frame(height: 44)
            .background {
                // A single toolbar item already has a shared glass surface on iOS 26.
                if #unavailable(iOS 26) {
                    Capsule()
                        .fill(.regularMaterial)
                        .overlay { Capsule().strokeBorder(.quaternary, lineWidth: 0.5) }
                        // A borderless Menu can exceed the height of a compact navigation bar.
                        .frame(height: 38)
                        .shadow(color: .black.opacity(0.10), radius: 2, y: 1)
                }
            }
    }
}

extension View {
    func toolbarHitArea() -> some View {
        frame(width: 44, height: 44).contentShape(Rectangle())
    }
}
