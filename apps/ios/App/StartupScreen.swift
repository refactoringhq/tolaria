import SwiftUI

@Observable @MainActor
final class StartupSession {
    let vaultID: String
    let label: String
    fileprivate let contact = StartupContact()
    var preview: StartupPreview
    var navigated = false
    var archived = false

    var title: String {
        if case .type(let name) = preview.scope,
           let type = preview.navigation?.types.first(where: { $0.name == name }) { return type.label }
        return preview.scope.title
    }

    init(vault: Vault, preview: StartupPreview) {
        vaultID = vault.id
        label = vault.label
        self.preview = preview
    }

    func usesCustomOrder(first: StartupPreview.Item?) -> Bool {
        if preview.scope == .favorites { return true }
        guard case .type = preview.scope else { return false }
        return first?.order != nil
    }

    func beginBrowsing(_ button: UIButton) {
        contact.menu = ObjectIdentifier(button)
    }

    func endBrowsing(_ button: UIButton) {
        if contact.menu == ObjectIdentifier(button) { contact.menu = nil }
    }

    func choose(_ scope: CollectionScope, archived: Bool = false) {
        guard preview.request == nil else { return }
        navigated = true
        preview.scope = scope
        self.archived = archived
    }
}

struct StartupScreen: View {
    @Bindable var session: StartupSession
    @Environment(Workspace.self) private var model
    @Environment(\.horizontalSizeClass) private var width
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var layoutSize = TabletLayout(width: 0)
    @State private var columns: NavigationSplitViewVisibility = .automatic
    @State private var collapsed = false
    @State private var window = LibraryWindow()

    private var split: Bool { width == .regular && UIDevice.current.userInterfaceIdiom == .pad }
    private var hasTabletHeading: Bool { split && textSize <= .xLarge }

    var body: some View {
        layout.background { StartupContactMonitor(contact: session.contact) }
    }

    @ViewBuilder private var layout: some View {
        if split {
            let slide = TabletSlide(width: layoutSize.width, layout: layoutSize, stage: layoutSize.initial)
            NavigationSplitView(columnVisibility: $columns) {
                navigation.navigationSplitViewColumnWidth(slide.sidebar)
            } content: {
                list.navigationSplitViewColumnWidth(slide.list)
            } detail: {
                if let failure = model.startupFailure {
                    StartupRecovery(failure: failure, preview: true)
                } else {
                    ProgressView().motionProbe(.loading)
                }
            }
            .navigationSplitViewStyle(.balanced)
            .onGeometryChange(for: TabletLayout.self) { [textSize] proxy in
                TabletLayout(width: proxy.size.width, accessibilityText: textSize.isAccessibilitySize)
            } action: { next in
                layoutSize = next
                columns = next.initial.visibility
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
            StartupNavigation(session: session)
        }
        .listStyle(.sidebar)
        .navigationTitle(session.label)
        .disabled(session.preview.request != nil)
    }

    private var list: some View {
        let rows = session.preview.rows(in: session.preview.scope, archived: session.archived)
        let total = session.preview.primaryCount(in: session.preview.scope) ?? rows.count
        let choices = rows.prefix(window.limit)
        let ordered = session.usesCustomOrder(first: choices.first)
        let groups = ordered ? [:] : Dictionary(grouping: choices) { Calendar.current.startOfDay(for: $0.modified) }
        let days = groups.keys.sorted(by: >)
        let headings = LibraryDatePolicy().headings(for: days, tablet: split)
        return List {
            if !split, let failure = model.startupFailure {
                StartupRecovery(failure: failure, preview: true, compact: true)
                    .listRowInsets(EdgeInsets())
            }
            if !hasTabletHeading {
                LibraryCollectionHeader(title: session.title, count: total, tablet: split, collapsed: $collapsed)
            }
            if case .folder = session.preview.scope { filter }
            if case .type = session.preview.scope { filter }
            if ordered {
                visibleRows(Array(choices), in: choices)
            } else {
                ForEach(days, id: \.self) { date in
                    if let heading = headings[date] { LibraryDate(heading: heading, tablet: split) }
                    visibleRows(groups[date] ?? [], in: choices)
                }
            }
        }
        .listStyle(.plain)
        .environment(\.defaultMinListRowHeight, split ? 18 : 30)
        .motionProbe(.list)
        .navigationTitle(collapsed && !hasTabletHeading ? session.title : "")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarRole(.editor)
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if model.startupFailure == nil {
                LibraryBar(filtering: .constant(false), query: .constant(""), selection: nil,
                           startup: session, tablet: split)
            }
        }
        .toolbar {
            if hasTabletHeading {
                TabletCollectionHeading(title: session.title, count: total)
            }
            actions
        }
        .disabled(session.preview.request != nil)
    }

    private func visibleRows(
        _ rows: [StartupPreview.Item], in windowRows: ArraySlice<StartupPreview.Item>
    ) -> some View {
        let edge = windowRows.last?.path
        let count = windowRows.count
        return ForEach(rows) { note in
            row(note)
                .libraryRowInsets(lastOnPhone: !split && rows.last?.path == note.path)
                .onAppear { if edge == note.path { window.reveal(after: count) } }
        }
    }

    private var filter: some View {
        CollectionArchiveFilter(counts: session.preview.counts(in: session.preview.scope), archived: $session.archived)
    }

    private func row(_ note: StartupPreview.Item) -> some View {
        DeferredListRow {
            Button {
                if model.startup === session {
                    session.preview.enqueue(.open(note.path))
                } else if model.startup == nil, model.startupFailure == nil,
                          model.active?.id == session.vaultID, let live = model.library[note.path] {
                    model.open(live)
                }
            } label: {
                HStack(alignment: .top, spacing: 10) {
                    badge(note.badge).frame(width: 24, height: 24).accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(note.title).modifier(LibraryText(.title, tablet: split)).lineLimit(2)
                        if let type = note.badge?.type {
                            Text(type).modifier(LibraryText(.preview, tablet: split))
                                .foregroundStyle(.libraryDetail).lineLimit(1)
                        }
                    }
                    Spacer(minLength: 0)
                    status(note)
                }
                .padding(.horizontal, split ? 16 : 20)
                .padding(.vertical, split ? 11 : 10)
                .frame(minHeight: 60)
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
            StartupMenu(session: session, split: split)
                .frame(width: 44, height: 44)
                .motionProbe(.menu)
        }
        if model.startupFailure == nil {
            ToolbarItem(placement: .topBarTrailing) { ProgressView() }
        }
    }

    @ViewBuilder private func badge(_ badge: StartupPreview.Badge?) -> some View {
        if let custom = badge?.custom, NoteIcon.catalog.resolve(custom) != nil {
            NoteIcon(value: custom, fallbackType: badge?.type)
        } else {
            TypeBadge(name: badge?.type ?? "", icon: badge?.symbol, color: badge?.color)
        }
    }

    private func status(_ note: StartupPreview.Item) -> some View {
        HStack(spacing: 5) {
            if session.preview.request == .open(note.path) {
                ProgressView()
            } else {
                if note.badge?.favorite == true {
                    PhosphorMark("star", size: 14, filled: true)
                        .foregroundStyle(.orange)
                        .accessibilityLabel(tr("sidebar.group.favorites"))
                }
                LibraryStamp(date: note.modified).modifier(LibraryText(.time, tablet: split))
                    .foregroundStyle(.libraryDetail)
            }
        }
        .fixedSize()
    }
}

/// Keep the same buttons mounted while a finger is down. The observer never
/// recognizes a gesture. UIKit still handles scrolling, cancellation and taps.
@MainActor
private final class StartupContact: UIGestureRecognizer {
    private var contacts = Set<ObjectIdentifier>()
    private var completion: CheckedContinuation<Void, Never>?

    var menu: ObjectIdentifier? {
        didSet { if menu == nil { resumeIfIdle() } }
    }

    func waitForRelease() async {
        guard !contacts.isEmpty || menu != nil else { return }
        await withCheckedContinuation { completion = $0 }
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        contacts.formUnion(touches.map(ObjectIdentifier.init))
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
        contacts.subtract(touches.map(ObjectIdentifier.init))
        if contacts.isEmpty { state = .failed }
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
        state = .failed
    }

    override func canBePrevented(by preventingGestureRecognizer: UIGestureRecognizer) -> Bool { false }

    override func reset() {
        super.reset()
        finish()
    }

    func finish() {
        contacts.removeAll()
        resumeIfIdle()
    }

    private func resumeIfIdle() {
        guard completion != nil else { return }
        // UIKit can present a menu or dispatch its choice just after touch-up.
        DispatchQueue.main.async { [self] in
            guard menu == nil, contacts.isEmpty else { return }
            completion?.resume()
            completion = nil
        }
    }
}

private struct StartupContactMonitor: UIViewRepresentable {
    let contact: StartupContact

    func makeUIView(context: Context) -> Anchor {
        let anchor = Anchor()
        anchor.isUserInteractionEnabled = false
        anchor.contact = contact
        return anchor
    }

    func updateUIView(_ view: Anchor, context: Context) {}

    static func dismantleUIView(_ view: Anchor, coordinator: ()) { view.detach() }

    final class Anchor: UIView {
        var contact: StartupContact?

        override func didMoveToWindow() {
            super.didMoveToWindow()
            guard let contact, contact.view !== window else { return }
            detach()
            contact.cancelsTouchesInView = false
            contact.delaysTouchesEnded = false
            window?.addGestureRecognizer(contact)
        }

        func detach() {
            guard let contact else { return }
            contact.view?.removeGestureRecognizer(contact)
            contact.finish()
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
                    session.choose(previous.preview.scope, archived: previous.archived)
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
        await startup?.contact.waitForRelease()
        resumeStartup()
        startup = nil
    }

    private func resumeStartup() {
        guard let startup, let active, incoming == nil, startup.preview.matches(active) else { return }
        let request = startup.preview.consume(for: active, fresh: library)
        if startup.navigated {
            let target = startup.preview.scope
            if StartupPreview.canResume(target, folders: folders, types: typeCatalog) {
                let archived = startup.archived && request != .create
                revealCollection(target, archived: archived)
                history.visit(Location(scope: target, path: nil, archived: archived))
            } else if request == .create {
                // A vanished destination must never create a file in the fallback collection.
                failed = "mobile.native.historyConflict"
                return
            }
        }
        applyStartupRequest(request)
    }

    private func applyStartupRequest(_ request: StartupPreview.Request?) {
        switch request {
        case .open(let path):
            if let note = library[path] { open(note) }
        case .create: create()
        case .search: presented = .search
        case .missing: failed = "mobile.editor.readFailed"
        case .destinationChanged: failed = "mobile.native.historyConflict"
        case nil: break
        }
    }

    func updateStartupList() {
        guard let active else { return }
        let cache = StartupCache(home: home)
        let previous = pendingCache
        let snapshot = library
        let directories = folders
        previous?.cancel()
        pendingCache = Task.detached(priority: .utility) {
            await previous?.value
            do { try await Task.sleep(for: .milliseconds(750)) } catch { return }
            guard !Task.isCancelled else { return }
            let preview = StartupPreview(vault: active, library: snapshot, folders: directories)
            guard !Task.isCancelled else { return }
            try? cache.save(preview)
        }
    }
}
