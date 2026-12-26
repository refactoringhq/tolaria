import SwiftUI

struct SavedViewSection: View {
    @Environment(Workspace.self) private var model
    @Binding var expanded: Bool
    let create: () -> Void
    @State private var editing: SavedView?
    @State private var deletion: SavedView?

    var body: some View {
        Section {
            if expanded {
                ForEach(model.savedViews) { view in
                    row(view).id(CollectionScope.view(view.path))
                }
            }
        } header: {
            SidebarCreationHeader(content: .views, expanded: $expanded, create: create)
        }
        .defersVaultChange(while: editing != nil || deletion != nil)
        .sheet(item: $editing) { SavedViewEditor(view: $0) }
        .confirmationDialog(tr("sidebar.action.deleteView"), isPresented: confirming, presenting: deletion) { view in
            Button(tr("sidebar.action.deleteView"), role: .destructive) {
                model.editViews(make: { .delete(view) })
            }
        } message: { view in Text(view.name) }
    }

    private var confirming: Binding<Bool> {
        Binding(get: { deletion != nil }, set: { if !$0 { deletion = nil } })
    }

    private func row(_ view: SavedView) -> some View {
        let scope = model.destination(for: view)
        return Button {
            model.show(scope)
        } label: {
            HStack {
                SavedViewIcon(draft: view.draft)
                Text(view.name).lineLimit(2)
                Spacer(minLength: 4)
                Text(model.count(for: scope), format: .number)
                    .font(.subheadline.monospacedDigit()).foregroundStyle(.secondary)
                Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.tertiary)
            }
            .contentShape(Rectangle())
        }
        .accessibilityAddTraits(model.scope == scope ? .isSelected : [])
        .accessibilityIdentifier("view." + view.path)
        .contextMenu { actions(view) }
        .accessibilityActions { actions(view) }
        .swipeActions(allowsFullSwipe: false) {
            remove(view)
            edit(view).tint(.indigo)
        }
    }

    @ViewBuilder private func actions(_ view: SavedView) -> some View {
        Group {
            edit(view)
            Button(tr("sidebar.action.moveViewUp"), systemImage: "arrow.up") {
                model.editViews(make: { try .move(view, offset: -1, in: model.savedViews) })
            }
            .disabled(view.id == model.savedViews.first?.id)
            Button(tr("sidebar.action.moveViewDown"), systemImage: "arrow.down") {
                model.editViews(make: { try .move(view, offset: 1, in: model.savedViews) })
            }
            .disabled(view.id == model.savedViews.last?.id)
            Divider()
            remove(view)
        }
        .disabled(model.busy || model.syncing)
    }

    private func edit(_ view: SavedView) -> some View {
        Button(tr("sidebar.action.editView"), systemImage: "pencil") {
            editing = view
        }
    }

    private func remove(_ view: SavedView) -> some View {
        Button(tr("sidebar.action.deleteView"), systemImage: "trash", role: .destructive) {
            deletion = view
        }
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
