import SwiftUI

struct Sidebar: View {
    @Environment(Workspace.self) private var model
    var inSplitView = false
    @State private var favorites = true
    @State private var folders = true
    @State private var rootFolderCount: Int?
    @State private var viewsExpanded = true
    @State private var addingView = false
    @State private var managingTypes = false
    @State private var priorViewCount = 0

    @State private var browsing: FolderBrowser?
    @State private var files = NativeFileActions()

    private struct FolderBrowser: Identifiable {
        let path: String?
        var id: String { path ?? "" }
    }

    var body: some View {
        List {
            Section {
                destination(.inbox, icon: "tray")
                destination(.all, icon: "doc.on.doc")
                destination(.archive, icon: "archivebox")
                if !model.assets.isEmpty {
                    Button(tr("mobile.native.files"), systemImage: "paperclip") { browsing = FolderBrowser(path: nil) }
                        .accessibilityIdentifier("sidebar.assets")
                }
            }
            if !model.library.favorites.isEmpty {
                Section(tr("sidebar.group.favorites"), isExpanded: $favorites) {
                    let visible = Array(model.library.favorites.prefix(8))
                    ForEach(visible) { note in
                        Button { model.showNeighborhood(note.path, split: inSplitView) } label: {
                            Label(note.title, systemImage: "star.fill").lineLimit(1)
                        }
                        .contextMenu { favoriteActions(note, in: visible) }
                        .accessibilityActions { favoriteActions(note, in: visible) }
                    }
                }
            }
            SavedViewSection(expanded: $viewsExpanded) {
                priorViewCount = model.savedViews.count
                addingView = true
            }
            TypeSectionList { managingTypes = true }
            Section {
                if folders {
                    ForEach(model.folders, id: \.self) { folder in
                        destination(.folder(folder), icon: "folder")
                            .padding(.leading, CGFloat(folder.split(separator: "/").count - 1) * 12)
                            .contextMenu { folderMenu(folder) }
                            .accessibilityActions { folderMenu(folder) }
                    }
                }
            } header: {
                SidebarCreationHeader(content: .folders, expanded: $folders) {
                    rootFolderCount = model.folders.count
                    model.fileAction = .createFolder(nil)
                }
            }
        }
        .onChange(of: model.fileAction?.id) {
            guard model.fileAction == nil, let count = rootFolderCount else { return }
            if model.folders.count > count { folders = true }
            rootFolderCount = nil
        }
        .listStyle(.sidebar)
        .motionProbe(.sidebar)
        // A collapsed section has no persistent row to host its sheets.
        .defersVaultChange(while: browsing != nil || addingView || managingTypes)
        .sheet(isPresented: $managingTypes) { TypeVisibility() }
        .sheet(isPresented: $addingView, onDismiss: revealCreatedView) { SavedViewEditor(view: nil) }
        .sheet(item: $browsing) { AssetBrowser(folder: $0.path) }
        .nativeFileActions(files)
        .navigationTitle(inSplitView ? tr("noteList.title.notes") : model.active?.label ?? tr("menu.vault"))
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button(tr("settings.title"), systemImage: "gearshape") { model.presented = .settings }
                    .accessibilityIdentifier("sidebar.settings")
            }
            ToolbarItem(placement: .topBarTrailing) { VaultMenu(compact: true) }
            ToolbarItem(placement: .bottomBar) { SyncButton() }
            ToolbarItem(placement: .bottomBar) {
                Button(tr("menu.view.commandPalette"), systemImage: "command") { model.presented = .commands }
            }
        }
    }

    @ViewBuilder private func favoriteActions(_ note: Note, in visible: [Note]) -> some View {
        if note.path != visible.first?.path {
            Button(tr("sidebar.action.moveFavoriteUp"), systemImage: "arrow.up") {
                model.execute { .favorites(.move(note.path, -1)) }
            }
        }
        if note.path != visible.last?.path {
            Button(tr("sidebar.action.moveFavoriteDown"), systemImage: "arrow.down") {
                model.execute { .favorites(.move(note.path, 1)) }
            }
        }
        Button(tr("mobile.native.showInFiles"), systemImage: "folder") {
            files.reveal((note.path as NSString).deletingLastPathComponent, in: model)
        }
        Button(tr("command.note.removeFavorite"), systemImage: "star.slash") {
            model.flag(note, "_favorite", enabled: false)
        }
    }

    @ViewBuilder private func folderMenu(_ folder: String) -> some View {
        Button(tr("sidebar.action.createNoteInFolderMenu"), systemImage: "square.and.pencil") {
            model.create(type: "Note", in: folder)
        }
        .disabled(model.busy || model.syncing)
        .accessibilityIdentifier("sidebar.folder.createNote")
        Button(tr("sidebar.action.createFolder"), systemImage: "folder.badge.plus") {
            model.fileAction = .createFolder(folder)
        }
        Button(tr("sidebar.action.renameFolder"), systemImage: "pencil") {
            model.fileAction = .rename(folder, folder: true)
        }
        Button(tr("sidebar.action.copyFolderPathMenu"), systemImage: "doc.on.doc") {
            UIPasteboard.general.string = folder
        }
        Button(tr("mobile.native.showInFiles"), systemImage: "folder") {
            files.reveal(folder, in: model)
        }
        .accessibilityIdentifier("sidebar.folder.reveal")
        if model.assets.contains(where: { $0.hasPrefix(folder + "/") }) {
            Button(tr("mobile.native.files"), systemImage: "paperclip") { browsing = FolderBrowser(path: folder) }
        }
        Button(tr("sidebar.action.deleteFolder"), systemImage: "trash", role: .destructive) {
            model.fileAction = .deleteFolder(folder)
        }
    }

    private func revealCreatedView() {
        if model.savedViews.count > priorViewCount { viewsExpanded = true }
    }

    private func destination(_ scope: CollectionScope, icon: String?) -> some View {
        let count = model.count(for: scope)
        return Button {
            model.show(scope)
        } label: {
            HStack {
                if let icon {
                    Image(systemName: icon).foregroundStyle(.tint).frame(width: 24)
                } else {
                    TypeBadge(name: scope.title)
                }
                Text(model.sidebarTitle(scope)).lineLimit(1)
                Spacer()
                Text(count, format: .number).font(.subheadline).foregroundStyle(.secondary)
                if model.scope == scope {
                    Image(systemName: "checkmark").font(.subheadline.bold()).foregroundStyle(.tint)
                } else if !inSplitView {
                    Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.tertiary)
                }
            }
            .contentShape(Rectangle())
        }
        .accessibilityIdentifier("sidebar." + scope.title)
        .accessibilityAddTraits(model.scope == scope ? .isSelected : [])
    }
}

extension Workspace {
    func count(for scope: CollectionScope) -> Int {
        if case .view(let name) = scope { return savedView(for: name)?.rows(in: library).count ?? 0 }
        return library.members(of: scope).count
    }
}

struct VaultMenu: View {
    @Environment(Workspace.self) private var model
    var compact = false

    private var name: String { model.active?.label ?? tr("menu.vault") }

    var body: some View {
        Menu {
            ForEach(model.catalog.vaults) { vault in
                Button {
                    if vault != model.active { model.selectVault(vault) }
                } label: {
                    if vault == model.active {
                        Label(vault.label, systemImage: "checkmark")
                    } else {
                        Text(vault.label)
                    }
                }
            }
            Divider()
            Button(tr("status.vault.createEmpty"), systemImage: "plus") { model.presented = .create }
            Button(tr("status.vault.manageWorkspaces"), systemImage: "folder") { model.presented = .vaults }
        } label: {
            if compact {
                Label(tr("status.vault.switch"), systemImage: "rectangle.stack.badge.plus")
            } else {
                HStack(spacing: 5) {
                    Text(name)
                        .lineLimit(1)
                        .truncationMode(.middle)
                    Image(systemName: "chevron.down.circle.fill")
                        .font(.subheadline).symbolRenderingMode(.hierarchical).foregroundStyle(.secondary)
                }
                .font(.headline)
                .foregroundStyle(.primary)
                .frame(maxWidth: UIDevice.current.userInterfaceIdiom == .pad ? 146 : 182)
                .accessibilityLabel(name)
                .accessibilityHint(tr("status.vault.switch"))
                .accessibilityShowsLargeContentViewer { Label(name, systemImage: "externaldrive") }
            }
        }
        .accessibilityIdentifier("vault.switcher")
    }
}
