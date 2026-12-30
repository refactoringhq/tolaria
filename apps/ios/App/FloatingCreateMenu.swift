import SwiftUI

/// Dark frosted floating creation popover rising from the Compose button,
/// pairing colored Phosphor icons with bold titles and concise descriptions.
struct FloatingCreateMenu: View {
    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduced
    @ScaledMetric(relativeTo: .subheadline) private var typeRowHeight: CGFloat = 42
    @State private var choosingType = false

    private let charcoal = Color(red: 0.17, green: 0.18, blue: 0.21)

    var body: some View {
        GeometryReader { proxy in
            let layout = cardLayout(in: proxy.frame(in: .global))
            ZStack(alignment: .bottomLeading) {
                Color.black.opacity(0.18)
                    .ignoresSafeArea()
                    .onTapGesture(perform: dismiss)
                    .accessibilityHidden(true)
                card(width: layout.width)
                    .padding(.leading, layout.leading)
                    .padding(.bottom, layout.bottom)
                    .transition(reduced
                        ? .opacity
                        : .scale(scale: 0.92, anchor: .bottomTrailing).combined(with: .opacity))
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
        }
        .workspaceSheet()
        .accessibilityAddTraits(.isModal)
        .background {
            Button(tr("common.cancel"), action: dismiss)
                .keyboardShortcut(.cancelAction)
                .frame(width: 0, height: 0)
                .clipped()
                .accessibilityHidden(true)
        }
    }

    private struct Placement {
        let width: CGFloat
        let leading: CGFloat
        let bottom: CGFloat
    }

    private func cardLayout(in bounds: CGRect) -> Placement {
        let fallbackWidth = min(286, max(220, bounds.width - 28))
        guard let anchor = model.composeAnchor, anchor.width > 0 else {
            return Placement(width: fallbackWidth, leading: max(14, bounds.width - fallbackWidth - 16), bottom: 86)
        }
        let localMaxX = anchor.maxX - bounds.minX
        let localMinY = anchor.minY - bounds.minY
        let rightAlignedFit = localMaxX - 14
        let width = rightAlignedFit >= 220 ? min(286, rightAlignedFit) : fallbackWidth
        let clampedLeading = min(max(14, localMaxX - width), max(14, bounds.width - width - 14))
        let bottom = min(max(24, bounds.height - localMinY + 12), max(24, bounds.height - 220))
        return Placement(width: width, leading: clampedLeading, bottom: bottom)
    }

    private func card(width: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            if choosingType {
                typeChoices
            } else {
                rootChoices
            }
        }
        .padding(8)
        .frame(width: width)
        .background {
            RoundedRectangle(cornerRadius: 24, style: .continuous)
                .fill(.ultraThinMaterial)
                .overlay {
                    RoundedRectangle(cornerRadius: 24, style: .continuous)
                        .fill(charcoal.opacity(0.92))
                }
        }
        .overlay {
            RoundedRectangle(cornerRadius: 24, style: .continuous)
                .strokeBorder(Color.white.opacity(0.12), lineWidth: 0.75)
        }
        .shadow(color: .black.opacity(0.32), radius: 24, y: 12)
        .environment(\.colorScheme, .dark)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("createMenu.card")
    }

    @ViewBuilder private var rootChoices: some View {
        CreateMenuRow(title: tr("command.note.newNote"), subtitle: tr("mobile.native.createNoteHint"),
                      icon: "plus", tint: .white, identifier: "createMenu.note") {
            dismiss()
            model.create()
        }
        CreateMenuRow(title: tr("mobile.native.createFromType"), subtitle: tr("mobile.native.createFromTypeHint"),
                      icon: "cube", tint: Color(red: 0.43, green: 0.70, blue: 1.0),
                      identifier: "createMenu.fromType") {
            if model.typeCatalog.visible.isEmpty {
                dismiss()
                model.presented = .newType
            } else {
                withAnimation(reduced ? nil : .snappy(duration: 0.2)) { choosingType = true }
            }
        }
        CreateMenuRow(title: tr("sidebar.action.createView"), subtitle: tr("mobile.native.createViewHint"),
                      icon: "funnel-simple", tint: Color(red: 0.37, green: 0.92, blue: 0.83),
                      identifier: "createMenu.view") {
            dismiss()
            model.presented = .newView
        }
        CreateMenuRow(title: tr("sidebar.action.createFolder"), subtitle: tr("mobile.native.createFolderHint"),
                      icon: "folder", tint: Color(red: 0.98, green: 0.75, blue: 0.14),
                      identifier: "createMenu.folder") {
            dismiss()
            model.fileAction = .createFolder(model.currentFolder)
        }
    }

    private var typeChoices: some View {
        VStack(alignment: .leading, spacing: 4) {
            Button {
                withAnimation(reduced ? nil : .snappy(duration: 0.2)) { choosingType = false }
            } label: {
                HStack(spacing: 6) {
                    PhosphorMark("caret-left", size: 15).foregroundStyle(.white.opacity(0.75))
                    Text(tr("mobile.native.createFromType"))
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.white)
                    Spacer()
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 8)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Divider().overlay(Color.white.opacity(0.12))
            ScrollView {
                VStack(alignment: .leading, spacing: 2) {
                    ForEach(model.typeCatalog.visible) { section in
                        typeRow(section)
                    }
                    Button {
                        dismiss()
                        model.presented = .newType
                    } label: {
                        HStack(spacing: 10) {
                            PhosphorMark("plus", size: 18).foregroundStyle(Color(red: 0.43, green: 0.70, blue: 1.0))
                            Text(tr("command.note.newType")).font(.subheadline.weight(.medium)).foregroundStyle(.white)
                            Spacer()
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 9)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
                .padding(.bottom, 4)
            }
            .scrollIndicators(.visible)
            .scrollBounceBehavior(.basedOnSize)
            .frame(height: min(340, CGFloat(model.typeCatalog.visible.count + 1) * typeRowHeight + 10))
        }
    }

    private func typeRow(_ section: TypeSection) -> some View {
        Button {
            dismiss()
            model.create(type: section.name, in: model.currentFolder)
        } label: {
            HStack(spacing: 10) {
                TypeBadge(name: section.name)
                Text(section.label).font(.subheadline.weight(.semibold)).foregroundStyle(.white)
                Spacer()
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 9)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("createMenu.type." + section.name)
    }

    private func dismiss() {
        model.createMenuOpen = false
    }
}

private struct CreateMenuRow: View {
    let title: String
    let subtitle: String
    let icon: String
    let tint: Color
    let identifier: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(alignment: .top, spacing: 12) {
                PhosphorMark(icon, size: 20)
                    .foregroundStyle(tint)
                    .frame(width: 24, height: 24)
                    .padding(.top, 1)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(.body.weight(.semibold))
                        .foregroundStyle(.white)
                    Text(subtitle)
                        .font(.footnote)
                        .foregroundStyle(.white.opacity(0.68))
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier(identifier)
    }
}
