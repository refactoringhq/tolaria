import SwiftUI

/// A sheet or confirmation owned by a child view must finish in the vault
/// that presented it. Nested panels have independent lifetimes.
private struct VaultPresentation: ViewModifier {
    @Environment(Workspace.self) private var model
    @State private var localKey = UUID()
    let active: Bool
    let owner: UUID?
    private var key: UUID { owner ?? localKey }

    func body(content: Content) -> some View {
        content
            .onChange(of: active, initial: true) { _, shown in
                if shown {
                    model.openPanels.insert(key)
                } else {
                    release()
                }
            }
            .onDisappear(perform: release)
    }

    private func release() {
        guard model.openPanels.remove(key) != nil else { return }
        Task { @MainActor in
            await Task.yield()
            model.processIncomingLink()
        }
    }
}

extension View {
    func defersVaultChange(while active: Bool, owner: UUID? = nil) -> some View {
        modifier(VaultPresentation(active: active, owner: owner))
    }
}
