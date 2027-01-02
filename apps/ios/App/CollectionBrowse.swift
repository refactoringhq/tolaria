import SwiftUI

struct CollectionFolders: View {
    @Environment(Workspace.self) private var model
    let choose: (CollectionOptions.Action) -> Void

    var body: some View {
        List {
            Button(tr("mobile.native.browseFolder"), phosphor: "folder-plus") {
                choose(.folder(.createFolder(nil)))
            }
            .accessibilityIdentifier("organize.newFolder")
            ForEach(model.folders, id: \.self) { path in
                HStack {
                    Button { choose(.show(.folder(path))) } label: {
                        Label(path, phosphor: "folder")
                            .foregroundStyle(.primary)
                            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                            .contentShape(Rectangle())
                    }
                    Menu {
                        Button(tr("sidebar.action.createFolder"), phosphor: "folder-plus") {
                            choose(.folder(.createFolder(path)))
                        }
                        Button(tr("sidebar.action.renameFolder"), phosphor: "pencil-simple") {
                            choose(.folder(.rename(path, folder: true)))
                        }
                    } label: {
                        PhosphorMark("dots-three").frame(minWidth: 44, minHeight: 44)
                    }
                    .accessibilityLabel(tr("editor.toolbar.moreActions"))
                }
                .buttonStyle(.borderless)
            }
        }
        .navigationTitle(sidebarHeading("sidebar.group.folders"))
    }
}

struct CollectionViews: View {
    @Environment(Workspace.self) private var model
    @State private var adding = false
    @State private var editing: SavedView?

    var body: some View {
        let views = model.savedViews.filter(\.editable)
        List {
            Button(tr("mobile.native.browseView"), phosphor: "plus") { adding = true }
                .accessibilityIdentifier("organize.newView")
            ForEach(views) { view in
                HStack {
                    Button { editing = view } label: {
                        HStack(spacing: 10) {
                            SavedViewIcon(draft: view.draft)
                            VStack(alignment: .leading) {
                                Text(view.name).foregroundStyle(.primary)
                                Text(view.path).font(.caption).foregroundStyle(.secondary)
                            }
                        }
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .contentShape(Rectangle())
                    }
                    OrderButtons(title: view.name, first: views.first?.id == view.id,
                                 last: views.last?.id == view.id, favorite: false) { step in
                        model.editViews(make: { try .move(view, offset: step, in: views) })
                    }
                }
                .buttonStyle(.borderless)
            }
        }
        .disabled(model.busy || model.syncing)
        .navigationTitle(tr("mobile.native.savedViews"))
        .sheet(isPresented: $adding) { SavedViewEditor(view: nil).workspaceSheet() }
        .sheet(item: $editing) { SavedViewEditor(view: $0).workspaceSheet() }
    }
}

struct CollectionTypes: View {
    @Environment(Workspace.self) private var model
    @State private var editing: TypeDraft?
    let create: Bool
    let choose: (CollectionOptions.Action) -> Void

    var body: some View {
        let catalog = model.typeCatalog
        List {
            if create {
                let templates = catalog.templates
                let names = Set(templates.map(\.name))
                if !templates.isEmpty {
                    Section(tr("customize.template")) { rows(templates) }
                }
                Section(tr("mobile.native.browseTyped")) {
                    rows(catalog.visible.filter { !names.contains($0.name) })
                }
            } else {
                rows(catalog.all)
            }
            Button(tr("mobile.native.browseType"), phosphor: "plus") { editing = TypeDraft(name: "") }
                .accessibilityIdentifier("organize.newType")
        }
        .disabled(model.busy || model.syncing)
        .navigationTitle(tr(create ? "mobile.native.fromTemplate" : "mobile.native.noteTypes"))
        .sheet(item: $editing) { TypeEditor(draft: $0).workspaceSheet() }
    }

    private func rows(_ sections: [TypeSection]) -> some View {
        ForEach(sections) { section in
            Button {
                if create { choose(.create(section.name)) } else { editing = section.draft }
            } label: {
                HStack(spacing: 10) {
                    TypeBadge(name: section.name)
                    Text(create ? section.name : section.label).foregroundStyle(.primary)
                    Spacer()
                    PhosphorMark(create ? "note-pencil" : "pencil-simple", size: 18)
                }
                .contentShape(Rectangle())
            }
            .accessibilityIdentifier("organize.type." + section.name)
        }
    }
}

struct CollectionFavorites: View {
    @Environment(Workspace.self) private var model

    var body: some View {
        let rows = model.favoriteRows
        List {
            if rows.isEmpty {
                ContentUnavailableView {
                    Label(tr("mobile.native.noFavorites"), phosphor: "star")
                } description: {
                    Text(tr("mobile.native.noFavoritesHint"))
                }
                .listRowBackground(Color.clear)
            }
            ForEach(rows) { note in
                HStack(spacing: 10) {
                    NoteIcon(value: note.noteIcon, fallbackType: note.type)
                    VStack(alignment: .leading) {
                        Text(note.title)
                        Text(note.path).font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer(minLength: 0)
                    OrderButtons(title: note.title, first: rows.first?.path == note.path,
                                 last: rows.last?.path == note.path, favorite: true) { step in
                        model.moveFavorite(note.path, by: step, in: rows)
                    }
                }
            }
        }
        .disabled(model.busy || model.syncing)
        .navigationTitle(tr("mobile.native.reorderFavorites"))
    }
}

private struct OrderButtons: View {
    let title: String
    let first: Bool
    let last: Bool
    let favorite: Bool
    let move: (Int) -> Void

    var body: some View {
        HStack(spacing: 0) {
            button(-1, key: favorite ? "sidebar.action.moveFavoriteUp" : "sidebar.action.moveViewUp")
                .disabled(first)
            button(1, key: favorite ? "sidebar.action.moveFavoriteDown" : "sidebar.action.moveViewDown")
                .disabled(last)
        }
        .buttonStyle(.borderless)
    }

    private func button(_ step: Int, key: String) -> some View {
        Button { move(step) } label: {
            PhosphorMark(step < 0 ? "caret-up" : "caret-down", size: 19)
                .frame(minWidth: 44, minHeight: 44)
                .contentShape(Rectangle())
        }
        .accessibilityLabel(tr(key) + ", " + title)
    }
}
