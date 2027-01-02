import SwiftUI

struct Sidebar: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.tabletSidebarExposed) private var sidebarExposed
    @Environment(\.tabletSidebarWidth) private var sidebarWidth
    var inSplitView = false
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

    private var rowInsets: EdgeInsets {
        let side: CGFloat = inSplitView ? 8 : 14
        let vertical: CGFloat = inSplitView ? 2 : 6
        return EdgeInsets(top: vertical, leading: side, bottom: vertical, trailing: side)
    }

    private var sidebar: some View {
        List {
            Section {
                if inSplitView { quickFind }
                destination(.inbox, icon: "tray")
                destination(.all, icon: "stack")
                SidebarFavorites(inSplitView: inSplitView, files: files) { disclosure in
                    destination(.favorites, icon: "star", tint: .orange, hasDisclosure: disclosure)
                }
                destination(.archive, icon: "archive", tint: .teal)
                TrashDestinationRow(tablet: inSplitView)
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
            .listRowInsets(rowInsets)
            .listRowBackground(inSplitView ? Color.clear : nil)
            .listRowSeparator(inSplitView ? .hidden : .automatic)
            SavedViewSection(expanded: $viewsExpanded, editing: $editingView, split: inSplitView) {
                priorViews = Set(model.savedViews.map(\.path))
                addingView = true
            }
            .listRowInsets(rowInsets)
            .listRowBackground(inSplitView ? Color.clear : nil)
            .listRowSeparator(inSplitView ? .hidden : .automatic)
            TypeSectionList(editing: $editingType, split: inSplitView) { managingTypes = true }
                .listRowInsets(rowInsets)
                .listRowBackground(inSplitView ? Color.clear : nil)
                .listRowSeparator(inSplitView ? .hidden : .automatic)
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
                SidebarCreationHeader(content: .folders, expanded: $folders, create: {
                    model.fileAction = .createFolder(nil)
                })
            }
            .listRowInsets(rowInsets)
            .listRowBackground(inSplitView ? Color.clear : nil)
            .listRowSeparator(inSplitView ? .hidden : .automatic)
        }
        .onChange(of: model.fileAction?.id) { trackFolderCreation() }
        .listStyle(.sidebar)
        .listSectionSpacing(typeSize.isAccessibilitySize ? 12 : 0)
        .environment(\.defaultMinListRowHeight, inSplitView ? 44 : 46)
        .contentMargins(.top, inSplitView ? 0 : nil, for: .scrollContent)
        .contentMargins(.horizontal, inSplitView ? 11 : nil, for: .scrollContent)
        .scrollContentBackground(inSplitView ? .hidden : .automatic)
        .background(inSplitView ? Color(uiColor: .systemGroupedBackground) : .clear)
        .safeAreaInset(edge: .bottom, spacing: 0) { SidebarFooter(split: inSplitView) }
        .ignoresSafeArea(.container, edges: .bottom)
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
        .navigationTitle(inSplitView ? "" : tr("mobile.native.browse"))
        .navigationBarTitleDisplayMode(inSplitView ? .inline : .automatic)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                VaultMenu(sidebarWidth: sidebarWidth, showName: showVaultName)
            }
            ToolbarItem(placement: .topBarTrailing) {
                if !inSplitView {
                    settings
                } else if sidebarExposed {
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
            }
        }
    }

    // Keep the switcher and collapse button out of the system overflow menu.
    private var showVaultName: Bool {
        !inSplitView || ((sidebarWidth ?? 0) >= 228 && typeSize < .xxLarge)
    }

    private var quickFindTitle: some View {
        Text(tr("mobile.native.quickFind")).font(.subheadline).foregroundStyle(.primary)
    }

    private var quickFind: some View {
        Button { model.presented = .search } label: {
            HStack(spacing: 8) {
                PhosphorMark("magnifying-glass", size: 20).frame(minWidth: 24).foregroundStyle(.secondary)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 0) {
                        quickFindTitle.fixedSize()
                        if !typeSize.isAccessibilitySize {
                            Spacer(minLength: 6)
                            Text(verbatim: "⌘ O").font(.footnote).foregroundStyle(.secondary).fixedSize()
                        }
                    }
                    quickFindTitle.fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .contentShape(Rectangle())
        }
        .accessibilityIdentifier("sidebar.quickFind")
        .accessibilityLabel(tr("mobile.native.quickFind"))
    }

    private var settings: some View {
        Button { model.presented = .settings } label: {
            Image(phosphor: "gear-six").toolbarHitArea()
        }
        .accessibilityLabel(tr("settings.title"))
        .accessibilityIdentifier("sidebar.settings")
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

    private func destination(_ scope: CollectionScope, icon: String, tint: Color = .accentColor,
                             hasDisclosure: Bool = false) -> some View {
        // Keep selection changes local to visible buttons instead of rebuilding the entire List.
        DeferredListRow {
            let count = model.pendingRows.count(in: scope, library: model.displayedLibrary)
            let selected = !model.browsingTrash && model.scope == scope
            Button {
                model.show(scope)
            } label: {
                SidebarRowLabel(title: model.sidebarTitle(scope), count: count, selected: selected,
                                split: inSplitView, hasDisclosure: hasDisclosure) {
                    PhosphorMark(icon, size: 21).foregroundStyle(tint)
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
    private let contents: FolderContents

    var warning: String { tr("mobile.native.deleteFolder") + "\n\n" + contents.summary }

    @MainActor init?(_ path: String, in model: Workspace) {
        guard let vault = model.active, !model.busy, !model.syncing, model.folders.contains(path) else { return nil }
        self.vault = vault
        self.path = path
        contents = model.folderInventory.contents(of: path)
    }

    @MainActor func submit(in model: Workspace) {
        guard model.active == vault else { return }
        model.cancelNoteSelection()
        model.execute {
            guard model.active == vault, model.folders.contains(path),
                  model.folderInventory.contents(of: path) == contents else { throw WorkspaceFileError.externalChange }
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
        } message: { request in
            Text(request.warning)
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
    let sidebarWidth: CGFloat?
    let showName: Bool
    private var nameWidth: CGFloat { min(146, (sidebarWidth ?? 320) - 170) }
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
            HStack(spacing: showName ? 7 : 4) {
                PhosphorMark("folder-open", size: 19).foregroundStyle(.tint)
                if showName {
                    Text(name).font(.subheadline.weight(.semibold))
                        .lineLimit(1).truncationMode(.middle)
                        .frame(maxWidth: nameWidth).fixedSize(horizontal: false, vertical: true)
                }
                PhosphorMark("caret-down", size: 12).foregroundStyle(.secondary)
            }
            .fixedSize(horizontal: true, vertical: false)
            .toolbarHitArea()
            .foregroundStyle(.primary)
        }
        .accessibilityLabel(name)
        .accessibilityValue(model.syncStatus)
        .accessibilityHint(tr("status.vault.switch"))
        .accessibilityIdentifier("vault.switcher")
    }
}
