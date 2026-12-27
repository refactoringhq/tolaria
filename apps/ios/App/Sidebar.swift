import SwiftUI

struct Sidebar: View {
    @Environment(Workspace.self) private var model
    var inSplitView = false
    @State private var favorites = true
    @State private var folders = true
    @State private var deletion: FolderDeletion?
    @State private var priorFolders: Set<String>?
    @State private var viewsExpanded = true
    @State private var addingView = false
    @State private var editingView: SavedView?
    @State private var editingType: TypeDraft?
    @State private var managingTypes = false
    @State private var priorViews = Set<String>()
    @State private var reveal: CollectionScope?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var browsing: FolderBrowser?
    @State private var files = NativeFileActions()

    private struct FolderBrowser: Identifiable {
        let path: String?
        var id: String { path ?? "" }
    }

    var body: some View {
        ScrollViewReader { reader in
            sidebar
                .onChange(of: reveal) {
                    guard let target = reveal else { return }
                    reveal = nil
                    withAnimation(reduceMotion ? nil : .smooth(duration: 0.25)) {
                        reader.scrollTo(target)
                    }
                }
        }
    }

    private var presentingSheet: Bool {
        browsing != nil || addingView || editingView != nil || managingTypes || editingType != nil
    }

    private var sidebar: some View {
        List {
            Section {
                destination(.inbox, icon: "tray")
                destination(.all, icon: "files")
                destination(.archive, icon: "archive-box")
                if !model.assets.isEmpty {
                    Button { browsing = FolderBrowser(path: nil) } label: {
                        Label { Text(tr("mobile.native.files")) } icon: { PhosphorMark("paperclip") }
                    }
                    .accessibilityIdentifier("sidebar.assets")
                }
            }
            let starred = model.favoriteRows
            if !starred.isEmpty {
                Section(tr("sidebar.group.favorites"), isExpanded: $favorites) {
                    let visible = Array(starred.prefix(8))
                    ForEach(visible) { note in
                        Button { model.showNeighborhood(note.path, split: inSplitView) } label: {
                            favoriteLabel(note, among: visible)
                        }
                        .accessibilityIdentifier("sidebar.favorite." + note.path)
                        .contextMenu { favoriteActions(note, in: starred) }
                        .accessibilityActions { favoriteActions(note, in: starred) }
                    }
                    .animation(reduceMotion ? nil : .smooth(duration: 0.25), value: visible.map(\.path))
                }
            }
            SavedViewSection(expanded: $viewsExpanded, editing: $editingView) {
                priorViews = Set(model.savedViews.map(\.path))
                addingView = true
            }
            TypeSectionList(editing: $editingType) { managingTypes = true }
            Section {
                if folders {
                    ForEach(model.folders, id: \.self) { folder in
                        destination(.folder(folder), icon: "folder")
                            .padding(.leading, CGFloat(folder.split(separator: "/").count - 1) * 12)
                            .contextMenu { folderMenu(folder) }
                            .accessibilityActions { folderMenu(folder) }
                            .modifier(FolderDeletionDialog(deletion: $deletion, path: folder))
                            .id(CollectionScope.folder(folder))
                    }
                }
            } header: {
                SidebarCreationHeader(content: .folders, expanded: $folders) {
                    model.fileAction = .createFolder(nil)
                }
            }
        }
        .onChange(of: model.fileAction?.id) { trackFolderCreation() }
        .listStyle(.sidebar)
        .motionProbe(.sidebar)
        // A collapsed section has no persistent row to host its sheets.
        .defersVaultChange(while: deletion != nil || presentingSheet)
        .sheet(item: $editingType) { TypeEditor(draft: $0).workspaceSheet() }
        .sheet(isPresented: $managingTypes) { TypeVisibility().workspaceSheet() }
        .sheet(item: $editingView) { SavedViewEditor(view: $0).workspaceSheet() }
        .sheet(isPresented: $addingView, onDismiss: revealCreatedView) { SavedViewEditor(view: nil).workspaceSheet() }
        .sheet(item: $browsing) { AssetBrowser(folder: $0.path).workspaceSheet() }
        .nativeFileActions(files)
        .navigationTitle(inSplitView ? tr("noteList.title.notes") : model.active?.label ?? tr("menu.vault"))
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button { model.presented = .settings } label: { PhosphorMark("gear-six") }
                    .accessibilityLabel(tr("settings.title"))
                    .accessibilityIdentifier("sidebar.settings")
            }
            ToolbarItem(placement: .topBarTrailing) { VaultMenu(placement: .sidebar) }
            ToolbarItem(placement: .bottomBar) { SyncButton() }
            ToolbarItem(placement: .bottomBar) {
                Button { model.presented = .commands } label: { PhosphorMark("command") }
                    .accessibilityLabel(tr("menu.view.commandPalette"))
            }
        }
    }

    private func favoriteLabel(_ note: Note, among visible: [Note]) -> some View {
        let duplicate = visible.contains { $0.path != note.path && $0.title == note.title }
        return Label {
            VStack(alignment: .leading, spacing: 2) {
                Text(note.title).lineLimit(1)
                if duplicate {
                    Text(note.path)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                        .truncationMode(.middle)
                }
            }
        } icon: {
            PhosphorMark("star")
        }
    }

    @ViewBuilder private func favoriteActions(_ note: Note, in starred: [Note]) -> some View {
        let visible = starred.prefix(8)
        if note.path != visible.first?.path {
            Button(tr("sidebar.action.moveFavoriteUp"), systemImage: "arrow.up") {
                model.moveFavorite(note.path, by: -1, in: starred)
            }
        }
        if note.path != visible.last?.path {
            Button(tr("sidebar.action.moveFavoriteDown"), systemImage: "arrow.down") {
                model.moveFavorite(note.path, by: 1, in: starred)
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
            deletion = FolderDeletion(folder, in: model)
        }
        .disabled(model.busy || model.syncing)
    }

    private func trackFolderCreation() {
        if case .createFolder = model.fileAction {
            priorFolders = Set(model.folders)
            return
        }
        guard model.fileAction == nil, let previous = priorFolders else { return }
        priorFolders = nil
        let added = Set(model.folders).subtracting(previous)
        guard added.count == 1, let folder = added.first else { return }
        folders = true
        reveal = .folder(folder)
    }

    private func revealCreatedView() {
        let added = Set(model.savedViews.map(\.path)).subtracting(priorViews)
        priorViews.removeAll()
        guard added.count == 1, let path = added.first else { return }
        viewsExpanded = true
        reveal = .view(path)
    }

    private func destination(_ scope: CollectionScope, icon: String?) -> some View {
        let count = model.pendingRows.count(in: scope, library: model.library)
        return Button {
            model.show(scope)
        } label: {
            HStack {
                if let icon {
                    PhosphorMark(icon).foregroundStyle(.tint).frame(width: 24)
                } else {
                    TypeBadge(name: scope.title)
                }
                Text(model.sidebarTitle(scope)).lineLimit(1)
                Spacer()
                Text(count, format: .number).font(.subheadline).foregroundStyle(.secondary)
                if model.scope == scope {
                    PhosphorMark("check", size: 17).foregroundStyle(.tint)
                } else if !inSplitView {
                    PhosphorMark("caret-right", size: 15).foregroundStyle(.tertiary)
                }
            }
            .contentShape(Rectangle())
        }
        .accessibilityIdentifier("sidebar." + scope.title)
        .accessibilityAddTraits(model.scope == scope ? .isSelected : [])
    }
}

/// Bind the confirmation to the vault and the full path that the user saw.
struct FolderDeletion {
    let path: String
    private let vault: Vault

    @MainActor init?(_ path: String, in model: Workspace) {
        guard let vault = model.active, !model.busy, !model.syncing, model.folders.contains(path) else { return nil }
        self.vault = vault
        self.path = path
    }

    @MainActor func submit(in model: Workspace) {
        guard model.active == vault else { return }
        model.cancelNoteSelection()
        model.execute {
            guard model.active == vault, model.folders.contains(path) else { throw WorkspaceFileError.externalChange }
            return .delete(path: path)
        }
    }
}

private struct FolderDeletionDialog: ViewModifier {
    @Environment(Workspace.self) private var model
    @Binding var deletion: FolderDeletion?
    let path: String

    private var choice: FolderDeletion? { deletion?.path == path ? deletion : nil }

    private var presented: Binding<Bool> {
        Binding(get: { choice != nil }, set: { if !$0 { dismiss() } })
    }

    private func dismiss() {
        if choice != nil { deletion = nil }
    }

    func body(content: Content) -> some View {
        content.confirmationDialog(Text(verbatim: path), isPresented: presented, titleVisibility: .visible,
                                   presenting: choice) { request in
            Button(tr("sidebar.action.deleteFolder"), role: .destructive) { request.submit(in: model) }
        } message: { _ in
            Text(tr("mobile.native.deleteFolder"))
        }
        .onDisappear(perform: dismiss)
    }
}

extension Workspace {
    func count(for scope: CollectionScope) -> Int {
        if case .view(let name) = scope {
            let notes = savedView(for: name)?.rows(in: library) ?? []
            return pendingRows.visible(notes, in: scope).count
        }
        return library.members(of: scope).count
    }
}

struct VaultMenu: View {
    @Environment(Workspace.self) private var model
    enum Placement { case sidebar, list, splitList }
    let placement: Placement

    private var split: Bool { placement == .splitList }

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
            if placement == .sidebar {
                PhosphorMark("folder-open").accessibilityLabel(tr("status.vault.switch"))
            } else {
                HStack(spacing: 5) {
                    Text(name)
                        .lineLimit(1)
                        .truncationMode(.middle)
                        .allowsTightening(split)
                    // Hiding the glyph from accessibility also hides the menu's hit target on iOS 18.
                    Text(verbatim: Phosphor.glyph("caret-down"))
                        .font(.custom("Phosphor", size: 11, relativeTo: .body))
                        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
                        .accessibilityLabel("")
                        .foregroundStyle(.secondary)
                        .frame(width: 17, height: 17)
                        .background(.quaternary, in: Circle())
                }
                .font(split ? .subheadline.weight(.semibold) : .headline)
                .foregroundStyle(Color.primary)
                .frame(maxWidth: split ? 132 : 182)
                .accessibilityHint(tr("status.vault.switch"))
                .accessibilityShowsLargeContentViewer { Label(name, systemImage: "externaldrive") }
            }
        }
        .accessibilityIdentifier("vault.switcher")
    }
}
