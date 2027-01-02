import SwiftUI

/// Dimmed backdrop hosting the floating Quick Find card near the top of the
/// current screen so the workspace remains spatially legible behind it.
struct QuickOpenOverlay: View {
    @Environment(Workspace.self) private var model
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduced
    let onDismiss: () -> Void

    var body: some View {
        GeometryReader { proxy in
            ZStack(alignment: .top) {
                Color.black.opacity(scheme == .dark ? 0.56 : 0.34)
                    .background(.ultraThinMaterial.opacity(0.30))
                    .ignoresSafeArea()
                    .onTapGesture { model.presented = nil }
                    .accessibilityHidden(true)
                QuickOpen(maxCardHeight: max(260, min(520, proxy.size.height - 10)))
                    .padding(.horizontal, 14)
                    .padding(.top, 4)
                    .padding(.bottom, 6)
                    .frame(maxWidth: 520)
                    .transition(reduced ? .opacity : .scale(scale: 0.96, anchor: .top).combined(with: .opacity))
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        }
        .workspaceSheet()
        .releaseNoteKeyboard(model.editor)
        .accessibilityAddTraits(.isModal)
        .onDisappear(perform: onDismiss)
    }
}
