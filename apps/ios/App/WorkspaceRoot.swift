import SwiftUI

struct WorkspaceRoot: View {
    @Environment(Workspace.self) private var model
    @Environment(\.horizontalSizeClass) private var width

    @State private var layoutWidth: UserInterfaceSizeClass?

    private var sheetPresentation: Binding<Presentation?> {
        Binding(get: {
            model.presented == .search ? nil : model.presented
        }, set: { next in
            if next != nil || model.presented != .search { model.presented = next }
        })
    }

    private var split: Bool {
        (layoutWidth ?? width) == .regular && UIDevice.current.userInterfaceIdiom == .pad
    }

    var body: some View {
        @Bindable var workspace = model
        Group {
            if let startup = model.startup {
                StartupScreen(session: startup)
            } else if model.loading {
                ProgressView().motionProbe(.loading)
            } else if let failure = model.startupFailure {
                StartupRecovery(failure: failure)
            } else if model.active == nil {
                NavigationStack { VaultManager() }
            } else if split {
                TabletWorkspace(covered: !workspace.workspaceSheets.isEmpty) { WorkspaceDetail() }
            } else {
                phone
            }
        }
        .environment(\.horizontalSizeClass, layoutWidth ?? width)
        .onChange(of: width, initial: true) { _, next in resize(to: next) }
        // Installing the fresh catalog must not unmount a pressed preview row.
        .id(model.startup?.vaultID ?? model.active?.id)
        .onChange(of: model.loading) { _, loading in
            if !loading && split { model.openInitialTabletNote() }
        }
        .background { if !model.loading && model.startupFailure == nil && model.welcomeStep == nil { shortcuts } }
        .overlay(alignment: .bottom) {
            VStack(spacing: 0) {
                NoteReadProgress().padding(.bottom, 50)
                if !compact || model.editor?.inspector != true {
                    if !model.showsRenameInHeader(compact: compact) { UndoNotice() }
                }
            }
        }
        .overlay(alignment: .bottom) { ConflictNotice() }
        .sheet(item: $workspace.fileAction, onDismiss: model.processIncomingLink) { action in
            NavigationStack { FileActionPanel(action: action) }.workspaceSheet()
        }
        .sheet(item: $workspace.linkedAsset, onDismiss: model.processIncomingLink) { asset in
            AssetReader(asset: asset).workspaceSheet()
        }
        .sheet(item: sheetPresentation, onDismiss: resumeWorkspace) { page in
            if page == .newView {
                SavedViewEditor(view: nil).workspaceSheet()
            } else {
                NavigationStack { Panel(page: page, compact: compact) }
                    .workspaceSheet()
                    .modifier(SettingsSheetSize(enabled: !compact && (page == .settings || page == .welcomeSetup)))
            }
        }
        .overlay { WorkspaceOverlays(resumeWorkspace: resumeWorkspace) }
        .modifier(WelcomeOverlay())
        .environment(\.tabletSheetIDs, $workspace.workspaceSheets)
        .alert(tr("status.sync.error"), isPresented: showError) {
            model.errorButtons
        } message: { Text(tr(model.failed ?? "")) }
    }

    // A compact window replaces the split view with a navigation stack. Capture
    // the current TextKit session before either hierarchy can remove its input.
    private func resize(to next: UserInterfaceSizeClass?) {
        guard UIDevice.current.userInterfaceIdiom == .pad, let next else { return }
        model.splitEditor = next == .regular
        defer { layoutWidth = next }
        guard let layoutWidth, next != layoutWidth,
              let editor = model.editor, !editor.reading, editor.finishComposition(),
              let position = EditorPanePosition(editor.tools) else { return }
        editor.tools.panePosition = position
    }

    private func resumeWorkspace() {
        model.runPendingCommand()
        model.processIncomingLink()
    }

    private var showError: Binding<Bool> {
        Binding(get: {
            let inspecting = compact && model.visibleEditor(compact: compact)?.inspector == true
            return !inspecting && model.workspaceFailureVisible
        }, set: { if !$0 { model.failed = nil } })
    }

    private enum Route: Hashable {
        case list
        case note(Int)
        case trashed(TrashItem)
    }

    private var routes: [Route] {
        if let item = model.trashedNote { return [.list, .trashed(item)] }
        guard model.pages.last == .editor else { return model.pages.isEmpty ? [] : [.list] }
        return [.list] + (0...model.navigationTrail.linkedSources.count).map(Route.note)
    }

    private var phonePath: Binding<[Route]> {
        let shown = routes
        return Binding(get: { shown }, set: { updated in
            // The workspace owns pushes. A stack still mounting the list can
            // echo its old path after the first note has already opened.
            guard updated.count < shown.count, shown.starts(with: updated), shown == routes else { return }
            changeRoutes(updated)
        })
    }

    private var phone: some View {
        NavigationStack(path: phonePath) {
            ZStack { Sidebar() }
                .navigationDestination(for: Route.self) { page in
                    switch page {
                    case .list: LibraryPane(tablet: false)
                    case .trashed(let item): TrashPreview(item: item, tablet: false)
                    case .note(let level): WorkspaceDetail(level: level)
                    }
                }
        }
    }

    private func changeRoutes(_ path: [Route]) {
        if case .note(let level) = path.last {
            let steps = model.navigationTrail.linkedSources.count - level
            if steps > 0 { model.travel(backward: true, steps: steps) }
        } else {
            model.changePhonePath(path.isEmpty ? [] : [model.browsingTrash ? .trash : .list])
        }
    }

    private var compact: Bool { UIDevice.current.userInterfaceIdiom == .phone || width == .compact }

    private var shortcuts: some View {
        Group {
            Button(tr("menu.view.commandPalette")) { model.presented = .commands }.keyboardShortcut("k")
            Button(tr("menu.file.quickOpen")) { model.presented = .search }.keyboardShortcut("o")
            Button(tr("menu.file.quickOpen")) { model.presented = .search }.keyboardShortcut("p")
            Button(tr("menu.edit.findInVault")) { model.presented = .search }
                .keyboardShortcut("f", modifiers: [.command, .shift])
            Button(tr("command.note.newNote")) { model.create() }.keyboardShortcut("n")
            Button(tr("sidebar.action.createFolder")) { model.fileAction = .createFolder(nil) }
                .keyboardShortcut("n", modifiers: [.command, .shift])
            Button(tr("settings.title")) { model.presented = .settings }.keyboardShortcut(",")
            Button(tr("command.view.editorOnly")) { model.chooseLayout(.editor, compact: compact) }
                .keyboardShortcut("1")
            Button(tr("command.view.editorNoteList")) { model.chooseLayout(.notes, compact: compact) }
                .keyboardShortcut("2")
            Button(tr("command.view.fullLayout")) { model.chooseLayout(.library, compact: compact) }
                .keyboardShortcut("3")
            if let editor = model.visibleEditor(compact: compact) {
                Button(tr("editor.toolbar.rawOpen")) { editor.toggleSource() }.keyboardShortcut("\\")
                InspectorShortcut(editor: editor, compact: compact)
                Button(tr("command.note.findInNote")) { editor.tools.find() }.keyboardShortcut("f")
                Button(tr("command.note.replaceInNote")) { editor.tools.find(replace: true) }
                    .keyboardShortcut("f", modifiers: [.command, .option])
                Button(tr("command.note.saveNote")) { model.perform {} }.keyboardShortcut("s")
            } else {
                Button(tr("menu.edit.findInVault")) { model.presented = .search }.keyboardShortcut("f")
            }
        }
        .labelStyle(.iconOnly)
        .frame(width: 0, height: 0)
        .clipped()
        .accessibilityHidden(true)
        .allowsHitTesting(false)
    }
}

private struct WorkspaceOverlays: View {
    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reducedMotion
    let resumeWorkspace: () -> Void

    var body: some View {
        ZStack {
            if model.presented == .search {
                QuickOpenOverlay(onDismiss: resumeWorkspace)
            }
            if model.createMenuOpen {
                FloatingCreateMenu()
            }
        }
        .animation(reducedMotion ? .easeOut(duration: 0.14) : .snappy(duration: 0.24),
                   value: model.presented == .search)
        .animation(reducedMotion ? .easeOut(duration: 0.14) : .snappy(duration: 0.24),
                   value: model.createMenuOpen)
    }
}

struct Panel: View {
    @Environment(Workspace.self) private var model
    let page: Presentation
    let compact: Bool

    var body: some View {
        content
            .navigationBarTitleDisplayMode(.inline)
            .releaseNoteKeyboard(model.editor)
            .overlay(alignment: .bottom) { NoteReadProgress() }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(tr("common.done"), phosphor: "x") { model.presented = nil }
                        .labelStyle(.iconOnly)
                        .disabled(page == .welcomeSetup && model.cloning)
                        .keyboardShortcut(.cancelAction)
                }
            }
            .alert(tr("status.sync.error"), isPresented: showError) {
                model.errorButtons
            } message: { Text(tr(model.failed ?? "")) }
            .presentationDragIndicator(.visible)
            .presentationDetents(detents)
    }

    private var detents: Set<PresentationDetent> {
        if page == .settings, UIDevice.current.userInterfaceIdiom == .phone {
            return [.fraction(0.96), .large]
        }
        guard page == .sync, !model.gitVault, model.review == nil,
              !model.syncRecord.presentation.needsAttention else { return [.large] }
        return [.medium, .large]
    }

    private var showError: Binding<Bool> {
        Binding(get: { model.failed != nil }, set: { if !$0 { model.failed = nil } })
    }

    @ViewBuilder private var content: some View {
        switch page {
        case .welcomeSetup: WelcomeSetup()
        case .welcomeAccount: HostedAccountSettings()
        case .settings: SettingsPanel()
        case .vaults: VaultManager()
        case .search: QuickOpen()
        case .commands: CommandPalette(compact: compact)
        case .sync: SyncPanel()
        case .create: CreateVault()
        case .newType: NewTypePanel()
        case .newView: SavedViewEditor(view: nil)
        }
    }
}

private struct WorkspaceDetail: View {
    @Environment(Workspace.self) private var model
    var level: Int?

    var body: some View {
        if let level {
            note(at: level)
        } else {
            detail
        }
    }

    @ViewBuilder private func note(at level: Int) -> some View {
        let sources = model.navigationTrail.linkedSources
        if level == sources.count {
            detail
        } else if sources.indices.contains(level), let path = sources[level].location.path,
                  let note = model.library[path], let disk = model.disk {
            LinkPreviewPage(note: note, disk: disk, position: sources[level].position)
                .id(path)
        }
    }

    @ViewBuilder private var detail: some View {
        if model.browsingTrash {
            TrashDetail()
        } else if let editor = model.displayedEditor {
            // A move replaces the document session. Keep the sheet and its chosen height alive.
            NoteScreen(editor: editor)
                .id(editor.id)
                .modifier(PropertyPresentation(editor: editor))
                .disabled(model.editor == nil)
        } else if model.readRequest != nil {
            // NoteReadProgress already presents a cancellable notice for slow reads.
            Color.clear
        } else if level == nil && model.scope == .inbox && model.library.awaitingFirstNote {
            FirstNoteWelcome()
        } else {
            TolariaEmptyState(tr("inspector.empty.noNoteSelected"), phosphor: "file-text") {
                Button(tr("command.note.newNote"), phosphor: "note-pencil") { model.create() }
                    .buttonStyle(.borderedProminent)
            }
        }
    }
}

/// During an interactive pop the previous page must not share the live input.
/// Only a completed gesture asks the workspace to open the saved destination.
private struct LinkPreviewPage: View {
    let note: Note
    let disk: VaultDisk
    let position: NotePosition?
    @State private var preview: EditorSession?

    var body: some View {
        ZStack {
            if let preview { NoteScreen(editor: preview) }
        }
        .disabled(true)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        .onAppear {
            let session = EditorSession(note: note, disk: disk)
            session.restoreVisit(position)
            session.suspended = true
            preview = session
        }
        .onDisappear { preview = nil }
    }
}

private extension Workspace {
    func retryRead(_ retry: ReadRetry) {
        guard retry.vault == active?.id, let note = library[retry.path] else { return }
        if let link = retry.headingLink { return retryHeading(link) }
        if retry.neighborhood { return showNeighborhood(note.path, split: true, visit: retry.visit) }
        retry.resume(in: navigationTrail, open: { open(note, visit: $0, linked: retry.linked) },
                     travel: { travel(backward: $0, steps: retry.steps) })
    }
}

extension Workspace {
    // Write backing state before notifying Observation so any synchronous view
    // re-evaluation triggered during willSet always observes the new value.
    var createMenuOpen: Bool {
        get {
            access(keyPath: \.createMenuOpen)
            return createMenuStorage
        }
        set {
            guard createMenuStorage != newValue else { return }
            createMenuStorage = newValue
            withMutation(keyPath: \.createMenuOpen) {}
        }
    }

    var welcomeStep: WelcomeTourStep? {
        get {
            access(keyPath: \.welcomeStep)
            return welcomeStepStorage
        }
        set {
            guard welcomeStepStorage != newValue else { return }
            welcomeStepStorage = newValue
            withMutation(keyPath: \.welcomeStep) {}
        }
    }

    var presented: Presentation? {
        get {
            access(keyPath: \.presented)
            return presentedStorage
        }
        set {
            let oldValue = presentedStorage
            guard oldValue != newValue else { return }
            presentedStorage = newValue
            didChangePresented(from: oldValue, to: newValue)
            withMutation(keyPath: \.presented) {}
        }
    }

    var workspaceFailureVisible: Bool {
        fileAction == nil && presented == nil && linkedAsset == nil && failed != nil
    }

    @ViewBuilder var errorButtons: some View {
        let write = failedWrite
        Button(tr("common.done"), role: .cancel) { self.dismissFailure(write) }
        if let retry = failedComparison {
            Button(tr("pulse.retry")) { self.compare(with: retry.target, request: retry.request) }
        } else if let retry = failedRead {
            Button(tr("pulse.retry")) { self.retryRead(retry) }
        } else if let write, !write.stale {
            Button(tr("pulse.retry")) { self.retryWrite(write) }
        } else if failed == "mobile.settings.loadFailed", let vault = active, vaultPreferencesUnavailable {
            Button(tr("pulse.retry")) { self.retryVaultPreferencesFromAlert(in: vault) }
        }
    }
}
