import SwiftUI

@Observable @MainActor
final class StartupSession {
    let label: String
    var preview: StartupPreview
    var navigated = false

    init(vault: Vault, preview: StartupPreview) {
        label = vault.label
        self.preview = preview
    }

    func choose(_ scope: CollectionScope) {
        navigated = true
        preview.scope = scope
    }
}

struct StartupScreen: View {
    @Bindable var session: StartupSession
    @Environment(Workspace.self) private var model
    @Environment(\.horizontalSizeClass) private var width
    @State private var columns: NavigationSplitViewVisibility = .automatic
    @State private var window = LibraryWindow()

    private var split: Bool { width == .regular && UIDevice.current.userInterfaceIdiom == .pad }

    var body: some View {
        if split {
            NavigationSplitView(columnVisibility: $columns) {
                navigation.navigationSplitViewColumnWidth(min: 238, ideal: 260, max: 320)
            } content: {
                list.navigationSplitViewColumnWidth(min: 300, ideal: 340, max: 450)
            } detail: {
                if let failure = model.startupFailure {
                    StartupRecovery(failure: failure, preview: true)
                } else {
                    ProgressView().motionProbe(.loading)
                }
            }
            .navigationSplitViewStyle(.balanced)
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width in
                columns = TabletLayout(width: width).initial.visibility
            }
        } else {
            NavigationStack {
                // A failed read must reveal Retry even after a long scroll in the preview.
                list.id(model.startupFailure != nil)
            }
        }
    }

    private var navigation: some View {
        List {
            Button(CollectionScope.inbox.title, systemImage: "tray") { session.choose(.inbox) }
            Button(CollectionScope.all.title, systemImage: "doc.on.doc") { session.choose(.all) }
            Button(CollectionScope.archive.title, systemImage: "archivebox") { session.choose(.archive) }
        }
        .listStyle(.sidebar)
        .navigationTitle(tr("noteList.title.notes"))
        .disabled(session.preview.request != nil)
    }

    private var list: some View {
        let choices = session.preview.rows(in: session.preview.scope).prefix(window.limit)
        let edge = choices.last?.path
        let count = choices.count
        return List {
            if !split, let failure = model.startupFailure {
                StartupRecovery(failure: failure, preview: true, compact: true)
                    .listRowInsets(EdgeInsets())
            }
            ForEach(choices, id: \.path) { note in
                row(note)
                    .onAppear { if edge == note.path { window.reveal(after: count) } }
            }
        }
        .listStyle(.plain)
        .motionProbe(.list)
        .navigationTitle(session.preview.scope.title)
        .toolbar { actions }
        .disabled(session.preview.request != nil)
    }

    private func row(_ note: StartupPreview.Item) -> some View {
        DeferredListRow {
            Button {
                session.preview.request = .open(note.path)
            } label: {
                HStack {
                    Text(note.title).font(.body.weight(.semibold)).lineLimit(1)
                    Spacer()
                    if session.preview.request == .open(note.path) {
                        ProgressView()
                    } else {
                        Text(note.modified, style: .time).font(.caption).foregroundStyle(.secondary)
                    }
                }
                .frame(minHeight: 50)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(model.startupFailure != nil)
            .accessibilityIdentifier("note." + note.path)
            .motionProbe(.row)
        }
    }

    @ToolbarContentBuilder private var actions: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) {
            Menu {
                Button(CollectionScope.inbox.title, systemImage: "tray") { session.choose(.inbox) }
                Button(CollectionScope.all.title, systemImage: "doc.on.doc") { session.choose(.all) }
                Button(CollectionScope.archive.title, systemImage: "archivebox") { session.choose(.archive) }
            } label: {
                Label(session.preview.scope.title, systemImage: split ? "list.bullet" : "sidebar.left")
                    .motionProbe(.menu)
            }
            .accessibilityIdentifier("startup.browse")
        }
        ToolbarItem(placement: .principal) { Text(session.label).font(.headline).lineLimit(1) }
        if model.startupFailure == nil { loadingActions }
    }

    @ToolbarContentBuilder private var loadingActions: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) { ProgressView() }
        ToolbarItem(placement: .bottomBar) { Spacer() }
        ToolbarItem(placement: .bottomBar) {
            Button { session.preview.request = .create } label: {
                Label(tr("command.note.newNote"), systemImage: "square.and.pencil")
                    .labelStyle(.iconOnly)
                    .font(.title3.weight(.medium))
                    .frame(minWidth: 48, minHeight: 44)
                    .motionProbe(.compose)
            }
            .keyboardShortcut("n")
            .accessibilityIdentifier("library.compose")
        }
    }
}

extension Workspace {
    func prepareStartup(_ catalog: VaultLibrary, previous: StartupSession?) async throws {
        if let vault = catalog.active {
            let cache = StartupCache(home: home)
            if let preview = await Task.detached(operation: { cache.read(vault) }).value {
                let session = StartupSession(vault: vault, preview: preview)
                if let previous, previous.navigated, previous.preview.matches(vault) {
                    session.choose(previous.preview.scope)
                }
                startup = session
                state.telemetry.capture(.startupPreview)
            }
        }
        #if DEBUG
        let environment = ProcessInfo.processInfo.environment
        if let delay = Int(environment["TOLARIA_PREPARATION_DELAY_MS"] ?? ""), (1...30_000).contains(delay) {
            try await Task.sleep(for: .milliseconds(delay))
        }
        #endif
        try await load(catalog, restoring: true)
        resumeStartup()
        startup = nil
    }

    private func resumeStartup() {
        guard let startup, let active, incoming == nil, startup.preview.matches(active) else { return }
        if startup.navigated {
            scope = startup.preview.scope
            history.visit(Location(scope: scope, path: nil))
        }
        switch startup.preview.consume(for: active, fresh: library) {
        case .open(let path):
            if let note = library[path] { open(note) }
        case .create: create()
        case .missing: failed = "mobile.editor.readFailed"
        case nil: break
        }
    }

    func updateStartupList() {
        guard let active else { return }
        let cache = StartupCache(home: home)
        let previous = pendingCache
        let snapshot = library
        previous?.cancel()
        pendingCache = Task.detached(priority: .utility) {
            await previous?.value
            guard !Task.isCancelled else { return }
            let preview = StartupPreview(vault: active, library: snapshot)
            guard !Task.isCancelled else { return }
            try? cache.save(preview)
        }
    }
}
