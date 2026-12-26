import SwiftUI

struct SavedViewSection: View {
    private struct Editing: Identifiable {
        let id = UUID()
        let view: SavedView?
    }

    @Environment(Workspace.self) private var model
    @State private var expanded = true
    @State private var editing: Editing?
    @State private var deletion: SavedView?

    var body: some View {
        Section(tr("sidebar.group.views"), isExpanded: $expanded) {
            ForEach(model.savedViews) { view in
                row(view)
            }
            controls
        }
        .defersVaultChange(while: editing != nil || deletion != nil)
        .sheet(item: $editing) { target in
            SavedViewEditor(view: target.view)
        }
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

    private var controls: some View {
        Button(tr("sidebar.action.createView"), systemImage: "plus.circle") {
            editing = Editing(view: nil)
        }
        .accessibilityIdentifier("view.create")
        .buttonStyle(.borderless)
        .disabled(model.busy || model.syncing)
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
            editing = Editing(view: view)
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
