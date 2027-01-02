import SwiftUI

struct Sidebar: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.tabletSidebarExposed) private var sidebarExposed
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
                destination(.favorites, icon: "star", tint: .orange)
                destination(.archive, icon: "archive-box", tint: .secondary)
                if !model.assets.isEmpty {
                    Button { browsing = FolderBrowser(path: nil) } label: {
                        SidebarRowLabel(title: tr("mobile.native.files"), count: model.assets.count,
                                        selected: false, split: inSplitView) {
                            PhosphorMark("paperclip", size: 25).foregroundStyle(.tint)
                        }
                    }
                    .accessibilityIdentifier("sidebar.assets")
                }
            }
            let starred = model.favoriteRows
            if !starred.isEmpty {
                Section {
                    if favorites {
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
                } header: {
                    SidebarCreationHeader(content: .favorites, expanded: $favorites)
                }
            }
            SavedViewSection(expanded: $viewsExpanded, editing: $editingView, split: inSplitView) {
                priorViews = Set(model.savedViews.map(\.path))
                addingView = true
            }
            TypeSectionList(editing: $editingType, split: inSplitView) { managingTypes = true }
            Section {
                if folders {
                    ForEach(model.folders, id: \.self) { folder in
                        destination(.folder(folder), icon: "folder")
                            .padding(.leading, folderIndent(folder))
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
        .contentMargins(.bottom, inSplitView ? 134 : 100, for: .scrollContent)
        .overlay(alignment: .bottomTrailing) {
            BrowseCreateButton(split: inSplitView)
                .padding(.trailing, inSplitView ? 16 : 21)
                .padding(.bottom, inSplitView ? 76 : 29)
                .ignoresSafeArea(.container, edges: .bottom)
        }
        .headerProminence(.increased)
        .textCase(nil)
        .motionProbe(.sidebar)
        // A collapsed section has no persistent row to host its sheets.
        .defersVaultChange(while: deletion != nil || presentingSheet)
        .sheet(item: $editingType) { TypeEditor(draft: $0).workspaceSheet() }
        .sheet(isPresented: $managingTypes) { TypeVisibility().workspaceSheet() }
        .sheet(item: $editingView) { SavedViewEditor(view: $0).workspaceSheet() }
        .sheet(isPresented: $addingView, onDismiss: revealCreatedView) { SavedViewEditor(view: nil).workspaceSheet() }
        .sheet(item: $browsing) { AssetBrowser(folder: $0.path).workspaceSheet() }
        .nativeFileActions(files)
        .navigationTitle(inSplitView ? model.active?.label ?? tr("menu.vault") : tr("mobile.native.browse"))
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                if inSplitView { settings } else { VaultMenu(showName: true) }
            }
            ToolbarItem(placement: .topBarTrailing) {
                if !inSplitView {
                    settings
                } else if sidebarExposed {
                    // Group VaultMenu and Hide Sidebar into one trailing item so a
                    // 212pt three-column iPad sidebar never overflows into a More menu.
                    HStack(spacing: 0) {
                        VaultMenu()
                        Button {
                            model.chooseLayout(.notes, compact: false)
                        } label: {
                            PhosphorMark("sidebar-simple")
                                .foregroundStyle(Color.primary)
                                .toolbarHitArea()
                        }
                        .accessibilityLabel(tr("command.view.editorNoteList"))
                        .accessibilityIdentifier("tablet.hideSidebar")
                    }
                } else {
                    VaultMenu()
                }
            }
        }
    }

    private var settings: some View {
        Button { model.presented = .settings } label: {
            Image(phosphor: "gear-six").toolbarHitArea()
        }
        .accessibilityLabel(tr("settings.title"))
        .accessibilityIdentifier("sidebar.settings")
    }

    private func favoriteLabel(_ note: Note, among visible: [Note]) -> some View {
        let duplicate = visible.contains { $0.path != note.path && $0.title == note.title }
        return Label {
            VStack(alignment: .leading, spacing: 2) {
                Text(note.title).lineLimit(typeSize.isAccessibilitySize ? 3 : 1)
                if duplicate {
                    Text(note.path)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                        .truncationMode(.middle)
                }
            }
        } icon: {
            PhosphorMark("star", size: 18, filled: true).foregroundStyle(.orange)
        }
    }

    @ViewBuilder private func favoriteActions(_ note: Note, in starred: [Note]) -> some View {
        let visible = starred.prefix(8)
        if note.path != visible.first?.path {
            Button(tr("sidebar.action.moveFavoriteUp"), phosphor: "arrow-up") {
                model.moveFavorite(note.path, by: -1, in: starred)
            }
        }
        if note.path != visible.last?.path {
            Button(tr("sidebar.action.moveFavoriteDown"), phosphor: "arrow-down") {
                model.moveFavorite(note.path, by: 1, in: starred)
            }
        }
        Button(tr("mobile.native.showInFiles"), phosphor: "folder") {
            files.reveal((note.path as NSString).deletingLastPathComponent, in: model)
        }
        Button(tr("command.note.removeFavorite"), phosphor: "star-half") {
            model.flag(note, "_favorite", enabled: false)
        }
    }

    @ViewBuilder private func folderMenu(_ folder: String) -> some View {
        Button(tr("sidebar.action.createNoteInFolderMenu"), phosphor: "note-pencil") {
            model.create(type: "Note", in: folder)
        }
        .disabled(model.busy || model.syncing)
        .accessibilityIdentifier("sidebar.folder.createNote")
        Button(tr("sidebar.action.createFolder"), phosphor: "folder-plus") {
            model.fileAction = .createFolder(folder)
        }
        Button(tr("sidebar.action.renameFolder"), phosphor: "pencil") {
            model.fileAction = .rename(folder, folder: true)
        }
        Button(tr("sidebar.action.copyFolderPathMenu"), phosphor: "copy") {
            UIPasteboard.general.string = folder
        }
        Button(tr("mobile.native.showInFiles"), phosphor: "folder") {
            files.reveal(folder, in: model)
        }
        .accessibilityIdentifier("sidebar.folder.reveal")
        if model.assets.contains(where: { $0.hasPrefix(folder + "/") }) {
            Button(tr("mobile.native.files"), phosphor: "paperclip") { browsing = FolderBrowser(path: folder) }
        }
        Button(tr("sidebar.action.deleteFolder"), phosphor: "trash", role: .destructive) {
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

    private func folderIndent(_ path: String) -> CGFloat {
        // Preserve space for the name even in deeply nested vaults.
        let depth = path.split(separator: "/").dropFirst().count
        return CGFloat(min(3, depth)) * (typeSize.isAccessibilitySize ? 8 : 12)
    }

    private func destination(_ scope: CollectionScope, icon: String, tint: Color = .accentColor) -> some View {
        // Keep selection changes local to visible buttons instead of rebuilding the entire List.
        DeferredListRow {
            let count = model.pendingRows.count(in: scope, library: model.displayedLibrary)
            let selected = model.scope == scope
            Button {
                model.show(scope)
            } label: {
                SidebarRowLabel(title: model.sidebarTitle(scope), count: count, selected: selected,
                                split: inSplitView) {
                    PhosphorMark(icon, size: 25).foregroundStyle(tint)
                }
            }
            .accessibilityIdentifier("sidebar." + scope.title)
            .accessibilityAddTraits(selected ? .isSelected : [])
        }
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
        let library = displayedLibrary
        if case .view(let name) = scope {
            guard let view = savedView(for: name) else { return 0 }
            if pendingRows.isEmpty { return view.count(in: library) }
            return pendingRows.visible(view.matching(in: library), in: scope).count
        }
        return library.sidebarCounts[scope] ?? library.members(of: scope).count
    }
}

struct VaultMenu: View {
    @Environment(Workspace.self) private var model
    var showName = false
    private var name: String { model.active?.label ?? tr("menu.vault") }

    var body: some View {
        Menu {
            Section(model.syncStatus) { SyncButton() }
            Divider()
            ForEach(model.catalog.vaults) { vault in
                Button {
                    if vault != model.active { model.selectVault(vault) }
                } label: {
                    if vault == model.active {
                        Label(vault.label, phosphor: "check")
                    } else {
                        Text(vault.label)
                    }
                }
            }
            Divider()
            Button(tr("status.vault.createEmpty"), phosphor: "plus") { model.presented = .create }
            Button(tr("status.vault.manageWorkspaces"), phosphor: "folder") { model.presented = .vaults }
        } label: {
            if showName {
                HStack(spacing: 7) {
                    PhosphorMark("folder-open", size: 19).foregroundStyle(.tint)
                    Text(name).font(.subheadline.weight(.semibold)).lineLimit(1)
                        .truncationMode(.middle).frame(maxWidth: 146).fixedSize(horizontal: false, vertical: true)
                    PhosphorMark("caret-down", size: 12).foregroundStyle(.secondary)
                }
                .fixedSize(horizontal: true, vertical: false)
                .foregroundStyle(.primary)
            } else {
                Image(phosphor: "folder-open").toolbarHitArea()
            }
        }
        .accessibilityLabel(name)
        .accessibilityValue(model.syncStatus)
        .accessibilityHint(tr("status.vault.switch"))
        .accessibilityIdentifier("vault.switcher")
    }
}
