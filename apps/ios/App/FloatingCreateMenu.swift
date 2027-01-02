import SwiftUI

/// The note-list pencil and Browse plus share creation commands, never their anchors.
struct FloatingCreateMenu: View {
    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.accessibilityReduceTransparency) private var opaque
    @Environment(\.layoutDirection) private var direction
    @ScaledMetric(relativeTo: .body) private var preferredWidth: CGFloat = 226
    @State private var page = Page.choices
    @State private var turned = false
    @State private var editingTemplate: TypeDraft?

    private enum Page { case choices, types, templates }
    private var tablet: Bool { UIDevice.current.userInterfaceIdiom == .pad }

    var body: some View {
        GeometryReader { proxy in
            let bounds = proxy.frame(in: .global)
            let anchor = model.browseComposeAnchor ?? model.composeAnchor
            ZStack(alignment: .bottomLeading) {
                Phosphor.color("#101521").opacity(tablet ? 0.12 : 0.19)
                    .ignoresSafeArea()
                    .onTapGesture(perform: dismiss)
                    .accessibilityHidden(true)
                card(at: anchor, in: bounds)
                if let source = model.browseComposeAnchor {
                    closeButton(at: source, in: bounds)
                }
            }
            .onChange(of: proxy.size.width) { if editingTemplate == nil { dismiss() } }
        }
        .workspaceSheet()
        .defersVaultChange(while: editingTemplate != nil)
        .sheet(item: $editingTemplate) { TypeEditor(draft: $0).workspaceSheet() }
        .accessibilityAddTraits(.isModal)
        .onAppear {
            withAnimation(reduced ? nil : .snappy(duration: 0.29)) { turned = true }
        }
        .background {
            Button(tr("common.cancel"), action: dismiss)
                .keyboardShortcut(.cancelAction)
                .frame(width: 0, height: 0)
                .clipped()
                .accessibilityHidden(true)
        }
    }

    private func closeButton(at source: CGRect, in bounds: CGRect) -> some View {
        Button(action: dismiss) {
            BrowseCreateMark(size: source.width, closing: turned)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(tr("window.close"))
        .accessibilityIdentifier("createMenu.close")
        .position(x: source.midX - bounds.minX, y: source.midY - bounds.minY)
    }

    private func card(at anchor: CGRect?, in bounds: CGRect) -> some View {
        let width = min(preferredWidth, max(0, bounds.width - 20))
        let trailing = direction == .rightToLeft
            ? (anchor?.minX ?? bounds.minX + 16) - bounds.minX
            : bounds.maxX - (anchor?.maxX ?? bounds.maxX - 16)
        let leading = max(10, bounds.width - width - max(10, trailing))
        let bottom = max(12, bounds.maxY - (anchor?.minY ?? bounds.maxY - 74) + 12)
        let shape = RoundedRectangle(cornerRadius: 23, style: .continuous)
        return ViewThatFits(in: .vertical) {
            content.fixedSize(horizontal: false, vertical: true)
            ScrollView { content }.scrollBounceBehavior(.basedOnSize)
        }
        .padding(6)
        .frame(width: width)
        .background(Phosphor.color("#1f2330").opacity(opaque ? 1 : 0.93), in: shape)
        .background(.ultraThinMaterial, in: shape)
        .overlay(shape.strokeBorder(.white.opacity(0.13), lineWidth: 0.75))
        .shadow(color: .black.opacity(0.22), radius: 21, y: 16)
        .environment(\.colorScheme, .dark)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("createMenu.card")
        .transition(reduced ? .opacity : .scale(scale: 0.65, anchor: .bottomTrailing).combined(with: .opacity))
        .padding(.leading, leading)
        .padding(.bottom, bottom)
        .padding(.top, 10)
    }

    private var content: some View {
        VStack(alignment: .leading, spacing: 0) {
            if page == .choices { rootChoices } else { typeChoices }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder private var rootChoices: some View {
        CreateMenuRow(title: tr("mobile.native.browseNote"), icon: "note-pencil", color: "#87b6ff", id: "note") {
            dismiss()
            model.create()
        }
        CreateMenuRow(title: tr("mobile.native.browseTyped"), icon: "files", color: "#9fe2d7", id: "fromType") {
            navigate(to: .types)
        }
        if tablet { templates }
        separator
        newType
        CreateMenuRow(title: tr("mobile.native.browseFolder"), icon: "folder-plus", color: "#ffcb78", id: "folder") {
            let folder = model.browseComposeAnchor == nil ? model.currentFolder : nil
            dismiss()
            model.fileAction = .createFolder(folder)
        }
        CreateMenuRow(title: tr("mobile.native.browseView"), icon: "funnel-simple", color: "#9ad5ff", id: "view") {
            dismiss()
            model.presented = .newView
        }
    }

    private var separator: some View {
        Divider().overlay(Color.white.opacity(0.18)).padding(.horizontal, 13).padding(.vertical, 5.5)
    }

    private var templates: some View {
        CreateMenuRow(title: tr("mobile.native.browseTemplate"), icon: "list-checks",
                      color: "#fca7af", id: "template") {
            navigate(to: .templates)
        }
    }

    private var newType: some View {
        CreateMenuRow(title: tr("mobile.native.browseType"), icon: "tag", color: "#d9adff", id: "newType") {
            dismiss()
            model.presented = .newType
        }
    }

    private var sections: [TypeSection] {
        let visible = model.typeCatalog.visible
        guard page == .templates else { return visible }
        return visible.filter { section in
            guard let template = section.definition?.template else { return false }
            return !template.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }
    }

    @ViewBuilder private var typeChoices: some View {
        let types = sections
        let needsTemplate = types.isEmpty && page == .templates
        let title = page == .templates ? tr("customize.template") : tr("mobile.native.browseTyped")
        CreateMenuRow(title: title, icon: "caret-left", color: "#ffffff", id: "back") {
            navigate(to: page == .templates && !tablet ? .types : .choices)
        }
        separator
        if !tablet && page == .types { templates }
        if needsTemplate {
            Text(tr("mobile.native.noTemplates"))
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .padding(14)
        }
        ForEach(needsTemplate ? model.typeCatalog.visible : types) { section in
            typeRow(section, configure: needsTemplate)
        }
        newType
    }

    private func typeRow(_ section: TypeSection, configure: Bool) -> some View {
        Button {
            if configure {
                editingTemplate = section.draft
            } else {
                dismiss()
                model.create(type: section.name, in: model.currentFolder)
            }
        } label: {
            HStack(spacing: 12) {
                TypeBadge(name: section.name)
                Text(section.label).font(.callout.weight(.medium)).foregroundStyle(.white)
                Spacer(minLength: 0)
                if configure { PhosphorMark("pencil-simple", size: 17).foregroundStyle(.secondary) }
            }
            .padding(.horizontal, 14)
            .frame(minHeight: 47)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("createMenu.type." + section.name)
    }

    private func navigate(to destination: Page) {
        withAnimation(reduced ? nil : .snappy(duration: 0.2)) { page = destination }
    }

    private func dismiss() {
        model.createMenuOpen = false
    }
}

private struct CreateMenuRow: View {
    let title: String
    let icon: String
    let color: String
    let id: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                PhosphorMark(icon, size: 21).foregroundStyle(Phosphor.color(color))
                Text(title)
                    .font(.callout.weight(.medium))
                    .foregroundStyle(.white)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 6)
            .frame(minHeight: 47)
            .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("createMenu." + id)
    }
}
