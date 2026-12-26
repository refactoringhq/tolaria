import SwiftUI

struct NoteList: View {
    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reducedMotion
    let tablet: Bool
    @State private var deletion: Note?
    @State private var editingView: SavedView?
    @State private var sortByTitle = false
    @State private var query = ""
    @State private var searching = false
    @State private var window = LibraryWindow()
    @State private var customizing = false

    @State private var editMode: EditMode = .inactive
    @State private var selection = Set<String>()
    @State private var deletingSelection = false

    private var selected: [String] {
        guard !selection.isEmpty else { return [] }
        return grouped.flatMap(\.notes).map(\.path).filter(selection.contains)
    }

    private var canSelect: Bool {
        if case .neighborhood = model.scope { return false }
        return model.board == nil
    }

    private var acceptsArrows: Bool {
        deletion == nil && editingView == nil && !customizing && !deletingSelection
    }

    private var shouldRestore: Bool {
        let paths = selected
        return !paths.isEmpty && paths.allSatisfy { model.library[$0]?.archived == true }
    }

    private var visibleNotes: [Note] {
        CollectionFilter(query, preferences: model.listPreferences)
            .filter(model.rows, in: model.library, display: model.displayedFields)
    }

    private typealias Day = NoteDay

    private var grouped: [Day] {
        let notes = visibleNotes
        if let sort = model.selectedType?.definition?.sort, !sort.isEmpty {
            return [Day(date: nil, notes: notes)]
        }
        if sortByTitle && model.currentView == nil {
            let sorted = notes.sorted { $0.title.localizedStandardCompare($1.title) == .orderedAscending }
            return [Day(date: nil, notes: sorted)]
        }
        if case .view = model.scope { return [Day(date: nil, notes: notes)] }
        let calendar = Calendar.current
        let groups = Dictionary(grouping: notes) { calendar.startOfDay(for: $0.modified) }
        return groups.keys.sorted(by: >).map { Day(date: $0, notes: groups[$0] ?? []) }
    }

    private func day(_ group: Day, edge: String?, count: Int) -> some View {
        Section {
            ForEach(group.notes) { note in
                DeferredListRow {
                    if editMode.isEditing {
                        NoteRow(note: note, display: model.displayedFields(for: note))
                            .motionProbe(.selectedRow)
                    } else {
                        row(note)
                    }
                }
                .tag(note.path)
                .selectionDisabled(!editMode.isEditing)
                .onAppear { if note.path == edge { window.reveal(after: count) } }
            }
        } header: {
            if let date = group.date { DayHeading(date: date, count: group.count) }
        }
    }

    private var list: some View {
        let groups = window.visible(grouped)
        let count = groups.reduce(0) { $0 + $1.notes.count }
        let edge = count == window.limit ? groups.last?.notes.last?.path : nil
        let files = visibleFiles
        // Changing the binding to nil rebuilds the list at the top on mode changes.
        return List(selection: $selection) {
            if showsFilter { filter.selectionDisabled() }
            ForEach(groups, id: \.date) { group in day(group, edge: edge, count: count) }
            if !files.isEmpty {
                Section(tr("mobile.native.files")) {
                    ForEach(files) { file in
                        DeferredListRow { fileRow(file) }.selectionDisabled()
                    }
                }
            }
        }
        .listStyle(.plain)
        .motionProbe(.list)
        .overlay {
            if groups.first?.notes.isEmpty != false && files.isEmpty {
                ContentUnavailableView(emptyMessage, systemImage: "tray")
            }
        }
        .id(model.scope)
        .animation(reducedMotion ? nil : .snappy, value: groups.flatMap(\.notes).map(\.path))
    }

    var body: some View {
        Group {
            if case .neighborhood(let path) = model.scope, let source = model.library[path] {
                neighborhood(source)
            } else if let board = model.board {
                VStack(spacing: 0) {
                    if showsFilter { filter.padding(.horizontal) }
                    KanbanBoard(layout: board, notes: visibleNotes)
                        .id(model.scope)
                }
            } else if tablet {
                NoteListArrows(enabled: acceptsArrows, window: $window, mode: $editMode, selection: $selection,
                               paths: { grouped.flatMap(\.notes).map(\.path) }, content: list)
            } else {
                list
            }
        }
        .pullToSync(model)
        .searchable(text: $query, isPresented: $searching, placement: .navigationBarDrawer(displayMode: .automatic),
                    prompt: tr("mobile.native.filter"))
        .navigationTitle(title)
        .toolbarRole(.editor)
        .navigationBarTitleDisplayMode(.large)
        .toolbar {
            if editMode.isEditing { selectionActions } else { actions }
        }
        .environment(\.editMode, $editMode)
        .sensoryFeedback(.selection, trigger: selection.count) { previous, current in current > previous }
        .modifier(ListSearchVisibility(searching: $searching))
        .modifier(TabletListTracking(tablet: tablet, query: $query, sortByTitle: sortByTitle))
        .onChange(of: model.scope) { resetList() }
        .onChange(of: model.active?.id) { resetList() }
        .sheet(isPresented: $customizing) { PrimaryListSettings(scope: model.scope) }
        .defersVaultChange(while: customizing || editingView != nil || deletion != nil || deletingSelection)
        .onChange(of: model.showArchived) { resetList() }
        .onChange(of: query) { window = LibraryWindow() }
        .confirmationDialog(tr("noteList.bulk.delete"), isPresented: $deletingSelection) {
            Button(tr("noteList.bulk.delete"), role: .destructive) { apply(.delete) }
        } message: { Text(selectionSummary) }
        .sheet(item: $editingView) { SavedViewEditor(view: $0) }
        .confirmationDialog(tr("command.note.deleteNote"), isPresented: showDeletion, presenting: deletion) { note in
            Button(tr("command.note.deleteNote"), role: .destructive) { model.remove(note) }
        } message: { note in Text(note.title) }
    }

    private var title: String {
        if case .neighborhood(let path) = model.scope { return model.library[path]?.title ?? model.scope.title }
        return model.currentView?.name ?? model.selectedType?.label ?? model.scope.title
    }

    private var showsFilter: Bool {
        switch model.scope {
        case .folder, .type: true
        default: false
        }
    }

    private var filter: some View {
        let counts = model.library.scopeCounts(model.scope, catalog: model.typeCatalog)
        let archived = Binding(get: { model.showArchived }, set: { model.show(model.scope, archived: $0) })
        return Picker("", selection: archived) {
            Text(tr("noteList.filter.open") + " (" + counts.open.formatted() + ")").tag(false)
            Text(tr("noteList.filter.archived") + " (" + counts.archived.formatted() + ")").tag(true)
        }
        .pickerStyle(.segmented)
        .listRowSeparator(.hidden)
    }

    private var emptyMessage: String {
        if !query.folded.isEmpty { return tr("noteList.noResults") }
        return switch model.scope {
        case .inbox: tr("noteList.empty.allOrganized")
        case .archive: tr("noteList.empty.noArchived")
        default: tr("noteList.empty.noNotes")
        }
    }

    private var showDeletion: Binding<Bool> {
        Binding(get: { deletion != nil }, set: { if !$0 { deletion = nil } })
    }

    private func row(_ note: Note) -> some View {
        Button { if !editMode.isEditing { model.open(note) } } label: {
            NoteRow(note: note, display: model.displayedFields(for: note))
        }
            .buttonStyle(NotePressStyle { select(note) })
            .accessibilityIdentifier("note." + note.path)
            .motionProbe(.row)
            .listRowInsets(EdgeInsets(top: 11, leading: 20, bottom: 11, trailing: 20))
            .listRowBackground(tablet && model.selected?.id == note.id ? Color.accentColor.opacity(0.12) : Color.clear)
            .swipeActions(edge: .trailing) {
                organize(note).tint(model.scope == .inbox ? .green : .indigo)
                favorite(note).tint(.orange)
                Button(tr("command.note.deleteNote"), systemImage: "trash", role: .destructive) {
                    model.state.telemetry.capture(.swipe(.delete))
                    deletion = note
                }
            }
            .swipeActions(edge: .leading, allowsFullSwipe: false) {
                NoteLocationActions(note: note).tint(.blue)
                Button(tr("filePreview.copyDeepLink"), systemImage: "link") { model.copyLink(note) }
                    .tint(.secondary)
            }
    }

    private func select(_ note: Note) {
        guard canSelect, !model.busy, !editMode.isEditing else { return }
        withAnimation(reducedMotion ? nil : .snappy) {
            selection = [note.path]
            editMode = .active
        }
    }

    private func favorite(_ note: Note) -> some View {
        Button(tr(note.favorite ? "command.note.removeFavorite" : "command.note.addFavorite"),
               systemImage: note.favorite ? "star.slash" : "star") {
            model.state.telemetry.capture(.swipe(.favorite))
            model.flag(note, "_favorite", enabled: !note.favorite)
        }
    }

    private func organize(_ note: Note) -> some View {
        let inbox = model.scope == .inbox
        let archive = note.archived ? "command.note.unarchiveNote" : "command.note.archiveNote"
        let symbol = note.archived ? "arrow.uturn.left" : "archivebox"
        return Button(tr(inbox ? "command.note.markOrganized" : archive), systemImage: inbox ? "checkmark" : symbol) {
            model.state.telemetry.capture(.swipe(inbox ? .organize : .archive))
            model.flag(note, inbox ? "_organized" : "_archived", enabled: inbox || !note.archived)
        }
    }

    @ToolbarContentBuilder private var actions: some ToolbarContent {
        ToolbarItem(placement: .principal) {
            if let section = model.selectedType {
                TypeCollectionTitle(section: section)
            } else {
                VaultMenu(placement: tablet ? .splitList : .list)
            }
        }
        ToolbarItem(placement: .topBarTrailing) { SyncButton() }
        ToolbarItem(placement: .topBarTrailing) { more }
        ToolbarItem(placement: .bottomBar) {
            Button(tr("noteList.mobileSearchPlaceholder"), systemImage: "magnifyingglass") { model.presented = .search }
                .labelStyle(.titleAndIcon)
                .accessibilityIdentifier("library.search")
        }
        ToolbarItem(placement: .bottomBar) { Spacer() }
        ToolbarItem(placement: .bottomBar) {
            Button { model.create() } label: {
                Label(tr("command.note.newNote"), systemImage: "square.and.pencil")
                    .labelStyle(.iconOnly)
                    .font(.title3.weight(.medium))
                    .frame(minWidth: 48, minHeight: 44)
                    .motionProbe(.compose)
            }
            .accessibilityIdentifier("library.compose")
        }
    }

}

private extension NoteList {
    func resetList() {
        query = ""
        window = LibraryWindow()
        customizing = false
        finish()
    }

    func neighborhood(_ source: Note) -> some View {
        NeighborhoodList(source: source, query: query) { row($0) }
            .id(model.scope)
            .motionProbe(.list)
    }

    var visibleFiles: [AssetReference] {
        guard !editMode.isEditing, !model.showArchived else { return [] }
        let paths: [String]
        switch model.scope {
        case .all: paths = model.assets.filter(model.listPreferences.files.includes)
        case .folder(let name): paths = model.assets.filter { $0.hasPrefix(name + "/") }
        default: return []
        }
        let matches = paths.filter { query.isEmpty || $0.localizedCaseInsensitiveContains(query) }
        return matches.compactMap(AssetReference.init).filter { !$0.metadata }
    }

    func fileRow(_ file: AssetReference) -> some View {
        Button { model.linkedAsset = file } label: {
            HStack(spacing: 12) {
                Image(systemName: file.icon).foregroundStyle(.tint)
                VStack(alignment: .leading, spacing: 3) {
                    Text(file.name).font(.body.weight(.medium)).lineLimit(2)
                    if !file.folder.isEmpty { Text(file.folder).font(.caption).foregroundStyle(.secondary) }
                }
                Spacer()
                PendingIndicator(path: file.path)
            }
            .padding(.vertical, 4)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("file." + file.path)
    }
}

private extension NoteList {
    var selectionSummary: String {
        tr("noteList.bulk.selectedCount").replacingOccurrences(of: "{count}", with: selected.count.formatted())
    }

    func finish() {
        withAnimation(reducedMotion ? nil : .snappy) {
            selection.removeAll()
            editMode = .inactive
        }
    }

    func apply(_ action: VaultBulkAction) {
        let paths = selected
        guard !paths.isEmpty else { return }
        model.bulkEdit(paths, action: action, completion: finish)
    }

    @ToolbarContentBuilder var selectionActions: some ToolbarContent {
        ToolbarItem(placement: .principal) {
            Text(selectionSummary).font(.headline).contentTransition(.numericText()).motionProbe(.bulk)
        }
        ToolbarItem(placement: .topBarTrailing) {
            Button(tr("common.done"), action: finish)
        }
        ToolbarItemGroup(placement: .bottomBar) {
            if model.scope == .inbox {
                Button(tr("noteList.bulk.organize"), systemImage: "checkmark") { apply(.organize) }
                    .disabled(selected.isEmpty || model.busy)
                Spacer()
            }
            if shouldRestore {
                Button(tr("noteList.bulk.unarchive"), systemImage: "arrow.uturn.left") { apply(.restore) }
                    .disabled(selected.isEmpty || model.busy)
            } else {
                Button(tr("noteList.bulk.archive"), systemImage: "archivebox") { apply(.archive) }
                    .disabled(selected.isEmpty || model.busy)
            }
            Spacer()
            Button(tr("noteList.bulk.delete"), systemImage: "trash", role: .destructive) { deletingSelection = true }
                .disabled(selected.isEmpty || model.busy)
        }
    }

    @ViewBuilder var sorting: some View {
        if let current = model.currentView {
            Button(tr("sidebar.action.editView"), systemImage: "slider.horizontal.3") { editingView = current }
        } else if model.board == nil && (model.selectedType?.definition?.sort ?? "").isEmpty {
            Picker(tr("noteList.title.notes"), selection: $sortByTitle) {
                Text(tr("noteList.sort.modified")).tag(false)
                Text(tr("noteList.sort.title")).tag(true)
            }
        }
    }

    var more: some View {
        Menu {
            if canSelect && !model.rows.isEmpty {
                Button(tr("menu.edit"), systemImage: "checklist") {
                    withAnimation(reducedMotion ? nil : .snappy) { editMode = .active }
                }
                .accessibilityIdentifier("library.edit")
            }
            Button(tr("sidebar.action.createFolder"), systemImage: "folder.badge.plus") {
                model.fileAction = .createFolder(model.currentFolder)
            }
            if model.scope == .all || model.scope == .inbox {
                Button(tr("mobile.native.listSettings"), systemImage: "slider.horizontal.3") { customizing = true }
                    .accessibilityIdentifier("library.customize")
            }
            sorting
            Button(tr("command.note.newType"), systemImage: "tag") { model.presented = .newType }
            Button(tr("command.note.undo"), systemImage: "arrow.uturn.backward") { model.undo() }
                .disabled(model.lastOperation?.canUndo != true)
            Button(tr("command.note.redo"), systemImage: "arrow.uturn.forward") { model.undo(redo: true) }
                .disabled(model.lastOperation?.canRedo != true)
            Divider()
            Button(tr("menu.view.commandPalette"), systemImage: "command") { model.presented = .commands }
            Button(tr("settings.title"), systemImage: "gearshape") { model.presented = .settings }
        } label: {
            Label(tr("editor.toolbar.moreActions"), systemImage: "ellipsis").motionProbe(.menu)
        }
        .accessibilityIdentifier("library.more")
    }
}
