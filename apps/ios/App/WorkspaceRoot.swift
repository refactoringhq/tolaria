import SwiftUI

struct WorkspaceRoot: View {
    @Environment(Workspace.self) private var model
    @Environment(\.horizontalSizeClass) private var width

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
            } else if width == .regular && UIDevice.current.userInterfaceIdiom == .pad {
                TabletWorkspace { detail }
            } else {
                phone
            }
        }
        .id(model.active?.id)
        .background { if !model.loading && model.startupFailure == nil { shortcuts } }
        .overlay(alignment: .bottom) {
            VStack(spacing: 0) {
                NoteReadProgress().padding(.bottom, 50)
                if !compact || model.editor?.inspector != true { UndoNotice() }
            }
        }
        .overlay(alignment: .bottom) { ConflictNotice() }
        .sheet(item: $workspace.fileAction, onDismiss: model.processIncomingLink) { action in
            NavigationStack { FileActionPanel(action: action) }
        }
        .sheet(item: $workspace.linkedAsset, onDismiss: model.processIncomingLink) { asset in
            AssetReader(asset: asset)
        }
        .sheet(item: $workspace.presented, onDismiss: resumeWorkspace) { page in
            NavigationStack { Panel(page: page) }
        }
        .alert(tr("status.sync.error"), isPresented: showError) {
            Button(tr("common.done"), role: .cancel) { model.failed = nil }
            if let retry = model.failedRead {
                Button(tr("pulse.retry")) { model.retryRead(retry) }
            } else if let edit = model.failedWrite {
                Button(tr("pulse.retry")) { model.retryWrite(edit) }
            }
        } message: { Text(tr(model.failed ?? "")) }
    }

    private func resumeWorkspace() {
        model.runPendingCommand()
        model.processIncomingLink()
    }

    private var showError: Binding<Bool> {
        Binding(get: {
            model.fileAction == nil && model.presented == nil && model.linkedAsset == nil && model.failed != nil
        }, set: { if !$0 { model.failed = nil } })
    }

    private var phone: some View {
        @Bindable var workspace = model
        return NavigationStack(path: $workspace.pages) {
            ZStack { Sidebar() }
                .navigationDestination(for: PhonePage.self) { page in
                    switch page {
                    case .list: NoteList(tablet: false)
                    case .editor: detail
                    }
                }
        }
        .onChange(of: model.pages) { previous, current in
            guard current.count < previous.count else { return }
            // Reconciliation can remove a deleted preview. Preserve the user's next tap.
            if previous.last != .editor || model.editor != nil { model.cancelNoteSelection() }
            if previous.last == .editor { model.leaveEditor() }
        }
    }

    @ViewBuilder private var detail: some View {
        if let editor = model.editor {
            NoteScreen(editor: editor).id(editor.id)
        } else {
            ContentUnavailableView {
                Label(tr("inspector.empty.noNoteSelected"), systemImage: "doc.text")
            } actions: {
                Button(tr("command.note.newNote")) { model.create() }
            }
        }
    }

    private var compact: Bool { UIDevice.current.userInterfaceIdiom == .phone || width == .compact }

    private var shortcuts: some View {
        Group {
            Button(tr("menu.view.commandPalette")) { model.presented = .commands }.keyboardShortcut("k")
            Button(tr("menu.file.quickOpen")) { model.presented = .search }.keyboardShortcut("o")
            Button(tr("menu.file.quickOpen")) { model.presented = .search }.keyboardShortcut("p")
            Button(tr("command.note.newNote")) { model.create() }.keyboardShortcut("n")
            Button(tr("sidebar.action.createFolder")) { model.fileAction = .createFolder(nil) }
                .keyboardShortcut("n", modifiers: [.command, .shift])
            Button(tr("settings.title")) { model.presented = .settings }.keyboardShortcut(",")
            Button(tr("editor.toolbar.rawOpen")) { model.editor?.toggleSource() }.keyboardShortcut("\\")
            Button(tr("inspector.title.properties")) { model.editor?.inspector.toggle() }
                .keyboardShortcut("i", modifiers: [.command, .shift])
            Button(tr("command.view.editorOnly")) { model.chooseLayout(.editor, compact: compact) }
                .keyboardShortcut("1")
            Button(tr("command.view.editorNoteList")) { model.chooseLayout(.notes, compact: compact) }
                .keyboardShortcut("2")
            Button(tr("command.view.fullLayout")) { model.chooseLayout(.library, compact: compact) }
                .keyboardShortcut("3")
            if let editor = model.editor {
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

struct Panel: View {
    @Environment(Workspace.self) private var model
    let page: Presentation

    var body: some View {
        content
            .navigationBarTitleDisplayMode(.inline)
            .releaseNoteKeyboard(model.editor)
            .overlay(alignment: .bottom) { NoteReadProgress() }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(tr("common.done"), systemImage: "xmark") { model.presented = nil }
                        .labelStyle(.iconOnly)
                        .keyboardShortcut(.cancelAction)
                }
            }
            .alert(tr("status.sync.error"), isPresented: showError) {
                Button(tr("common.done"), role: .cancel) { model.failed = nil }
                if let retry = model.failedRead {
                    Button(tr("pulse.retry")) { model.retryRead(retry) }
                } else if let edit = model.failedWrite {
                    Button(tr("pulse.retry")) { model.retryWrite(edit) }
                }
            } message: { Text(tr(model.failed ?? "")) }
            .presentationDragIndicator(.visible)
            .presentationDetents(detents)
    }

    private var detents: Set<PresentationDetent> {
        guard page == .sync, !model.gitVault, model.review == nil,
              model.syncRecord.status != .diverged else { return [.large] }
        return [.medium, .large]
    }

    private var showError: Binding<Bool> {
        Binding(get: { model.failed != nil }, set: { if !$0 { model.failed = nil } })
    }

    @ViewBuilder private var content: some View {
        switch page {
        case .settings: SettingsPanel()
        case .vaults: VaultManager()
        case .search: QuickOpen()
        case .commands: CommandPalette()
        case .sync: SyncPanel()
        case .create: CreateVault()
        case .newType: NewTypePanel()
        }
    }
}

private extension Workspace {
    func retryRead(_ retry: ReadRetry) {
        guard retry.vault == active?.id, let note = library[retry.path] else { return }
        if retry.neighborhood { return showNeighborhood(note.path, split: true) }
        retry.resume(in: history, open: { open(note, query: $0) }, travel: { travel(backward: $0) })
    }
}
