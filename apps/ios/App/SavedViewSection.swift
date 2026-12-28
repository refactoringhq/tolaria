import SwiftUI

struct SavedViewSection: View {
    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Binding var expanded: Bool
    @Binding var editing: SavedView?
    let create: () -> Void
    @State private var deletion: SavedView?

    var body: some View {
        Section {
            if expanded {
                let views = model.savedViews
                ForEach(views) { view in
                    row(view, among: views).id(CollectionScope.view(view.path))
                }
                .animation(reduceMotion ? nil : .smooth(duration: 0.25), value: views.map(\.path))
            }
        } header: {
            SidebarCreationHeader(content: .views, expanded: $expanded, create: create)
        }
        .defersVaultChange(while: deletion != nil)
    }

    @ViewBuilder private func row(_ view: SavedView, among views: [SavedView]) -> some View {
        let item = link(view, among: views)
        if view.editable {
            let editable = views.filter(\.editable)
            item.contextMenu { actions(view, in: editable) }
                .accessibilityActions { actions(view, in: editable) }
                .modifier(ViewDeletionDialog(deletion: $deletion, path: view.path))
                .swipeActions(allowsFullSwipe: false) {
                    remove(view)
                    edit(view).tint(.indigo)
                }
        } else if view.warnings.isEmpty {
            item
        } else {
            let detail = tr("editor.slash.callout.warning") + " " + view.warnings.map(\.detail).joined(separator: ", ")
            item.accessibilityHint(Text(verbatim: detail)).help(Text(verbatim: detail))
        }
    }

    private func link(_ view: SavedView, among views: [SavedView]) -> some View {
        let scope = model.destination(for: view)
        return Button {
            model.show(scope)
        } label: {
            Label {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(view.name).font(.body).lineLimit(2)
                        if views.contains(where: { $0.path != view.path && $0.name == view.name }) {
                            Text(view.path)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                                .lineLimit(1)
                                .truncationMode(.middle)
                        }
                    }
                    Spacer(minLength: 4)
                    Text(model.count(for: scope), format: .number)
                        .font(.subheadline).foregroundStyle(.secondary)
                    if model.scope == scope {
                        PhosphorMark("check", size: 17).foregroundStyle(.tint)
                    } else {
                        PhosphorMark("caret-right", size: 15).foregroundStyle(.tertiary)
                    }
                }
            } icon: {
                if view.warnings.isEmpty {
                    PhosphorMark(view.draft.icon.isEmpty ? "stack" : view.draft.icon, size: 25)
                        .foregroundStyle(Phosphor.color(view.draft.color))
                } else {
                    PhosphorMark("warning", size: 25).foregroundStyle(.orange)
                }
            }
            .contentShape(Rectangle())
        }
        .accessibilityAddTraits(model.scope == scope ? .isSelected : [])
        .accessibilityIdentifier("view." + view.path)
    }

    @ViewBuilder private func actions(_ view: SavedView, in views: [SavedView]) -> some View {
        Group {
            edit(view)
            Button(tr("sidebar.action.moveViewUp"), phosphor: "arrow-up") {
                model.editViews(make: { try .move(view, offset: -1, in: views) })
            }
            .disabled(view.id == views.first?.id)
            Button(tr("sidebar.action.moveViewDown"), phosphor: "arrow-down") {
                model.editViews(make: { try .move(view, offset: 1, in: views) })
            }
            .disabled(view.id == views.last?.id)
            Divider()
            remove(view)
        }
        .disabled(model.busy || model.syncing)
    }

    private func edit(_ view: SavedView) -> some View {
        Button(tr("sidebar.action.editView"), phosphor: "pencil") {
            editing = view
        }
    }

    private func remove(_ view: SavedView) -> some View {
        Button(tr("sidebar.action.deleteView"), phosphor: "trash", role: .destructive) {
            deletion = view
        }
    }
}

private struct ViewDeletionDialog: ViewModifier {
    @Environment(Workspace.self) private var model
    @Binding var deletion: SavedView?
    let path: String

    private var choice: SavedView? { deletion?.path == path ? deletion : nil }

    private var presented: Binding<Bool> {
        Binding(get: { choice != nil }, set: { if !$0 { dismiss() } })
    }

    private func dismiss() {
        if choice != nil { deletion = nil }
    }

    func body(content: Content) -> some View {
        content.confirmationDialog(Text(verbatim: choice?.name ?? ""), isPresented: presented,
                                   titleVisibility: .visible, presenting: choice) { view in
            Button(tr("sidebar.action.deleteView"), role: .destructive) {
                model.editViews(make: { .delete(view) })
            }
        } message: { view in Text(verbatim: view.path) }
        .onDisappear(perform: dismiss)
    }
}

struct SavedViewIcon: View {
    let draft: ViewDraft

    var body: some View {
        Text(Phosphor.glyph(draft.icon.isEmpty ? "stack" : draft.icon))
            .font(.custom("Phosphor", size: 21, relativeTo: .body))
            .foregroundStyle(Phosphor.color(draft.color))
            .frame(minWidth: 24)
            .accessibilityHidden(true)
    }
}
