import SwiftUI

extension View {
    // Keep the glyph at its intrinsic size and let iOS draw the toolbar button.
    func toolbarHitArea() -> some View {
        frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
    }
}
