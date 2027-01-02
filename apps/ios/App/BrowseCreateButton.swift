import SwiftUI

struct BrowseCreateButton: View {
    @Environment(Workspace.self) private var model
    @State private var anchor = CGRect.zero
    let split: Bool

    private var expanded: Bool { model.createMenuOpen && model.browseComposeAnchor != nil }

    var body: some View {
        Button(action: present) {
            BrowseCreateMark(size: split ? 47 : 54)
        }
        .buttonStyle(.plain)
        .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { anchor = $0 }
        .disabled(model.busy || model.syncing || model.active == nil)
        .opacity(expanded ? 0 : 1)
        .sensoryFeedback(.impact(flexibility: .soft), trigger: expanded) { _, open in open }
        .accessibilityLabel(tr("common.create"))
        .accessibilityIdentifier("sidebar.create")
    }

    private func present() {
        guard !anchor.isEmpty, !model.createMenuOpen, model.presented == nil else { return }
        model.browseComposeAnchor = anchor
        model.createMenuOpen = true
    }
}

/// The overlay replaces the plus at precisely the same screen location.
struct BrowseCreateMark: View {
    let size: CGFloat
    var closing = false

    var body: some View {
        PhosphorMark("plus", size: 27)
            .rotationEffect(.degrees(closing ? 45 : 0))
            .foregroundStyle(.white)
            .frame(width: size, height: size)
            .background(Phosphor.color("#155dff"), in: Circle())
            .overlay(Circle().strokeBorder(.white.opacity(0.24), lineWidth: 0.6))
            .shadow(color: Phosphor.color("#113ca4").opacity(0.18), radius: 4, y: 3)
            .shadow(color: Phosphor.color("#1041a0").opacity(0.16), radius: 11, y: 6)
            .contentShape(Circle())
    }
}
