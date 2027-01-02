import SwiftUI

struct NoteList: View {
    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reducedMotion
    let tablet: Bool
    @State private var deletion: NoteListDeletion?
    @State private var editingView: SavedView?
    @State private var editingType: TypeDraft?
    @State private var sortByTitle = false
    @State private var query = ""
    @State private var searching = false
    @State private var window = LibraryWindow()
    @State private var collapsed = false
    @Environment(\.tabletColumnSpace) private var columnSpace
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var customizing = false
    @State private var editMode: EditMode = .inactive
    @State private var marked = MarkedNotes()
    @State private var moving: SelectionMove?
    @State private var heldPath: String?
    @State private var swipes = NoteSwipeState()

    private var selection: Binding<Set<String>> {
        Binding(get: { marked.paths }, set: { marked.update($0, in: model.library) })
    }

    private var selected: [String] {
        let selection = marked.paths
        guard !selection.isEmpty else { return [] }
        return orderedRows.map(\.path).filter(selection.contains)
    }

    private var canSelect: Bool {
        if case .neighborhood = model.scope { return false }
        return model.board == nil
    }

    private var presentingSheet: Bool { editingView != nil || editingType != nil || customizing || moving != nil }
    private var acceptsArrows: Bool { deletion == nil && !presentingSheet }

    private func filtered(_ rows: [Note]) -> [Note] {
        CollectionFilter(query, preferences: model.listPreferences)
            .filter(rows, in: model.library, display: model.displayedFields)
    }

    private var orderedRows: [Note] { ordered(filtered(model.listRows)) }

    private var displayedRows: [Note] {
        guard tablet, let draft = model.replacingDraft, draft.scope == model.scope,
              draft.archived == model.showArchived else { return orderedRows }
        let rows = model.rows(in: draft.library)
        let visible = model.pendingRows.visible(rows, in: model.scope, archived: model.showArchived)
        return ordered(filtered(visible))
    }

    private var customOrder: Bool {
        model.currentView != nil || model.selectedType?.definition?.sort?.isEmpty == false
    }

    private func ordered(_ notes: [Note]) -> [Note] {
        guard sortByTitle, !customOrder else { return notes }
        return notes.sorted { $0.title.localizedStandardCompare($1.title) == .orderedAscending }
    }

    private func visibleGroups(_ notes: [Note]) -> [NoteDay] {
        let ungrouped = model.scope == .favorites || customOrder || sortByTitle
        if ungrouped { return window.visible([NoteDay(date: nil, notes: notes)]) }
        let calendar = Calendar.current
        return window.visibleDays(notes) { calendar.startOfDay(for: $0.modified) }
    }

    @ViewBuilder private func day(_ group: NoteDay, headings: [Date: LibraryDatePolicy.Heading],
                                  edge: String?, count: Int) -> some View {
        if let date = group.date, let heading = headings[date] {
            LibraryDate(heading: heading, tablet: tablet).selectionDisabled()
        }
        ForEach(group.notes) { note in
            DeferredListRow { row(note) }
                .libraryRowInsets(lastOnPhone: !tablet && group.notes.last?.path == note.path)
                .tag(note.path)
                .selectionDisabled(!editMode.isEditing)
                .onAppear { if note.path == edge { window.reveal(after: count) } }
        }
    }

    private var list: some View {
        let rows = displayedRows
        let visible = visibleGroups(rows)
        let groups = swipes.display(visible)
        let headings = LibraryDatePolicy().headings(for: groups.compactMap(\.date), tablet: tablet)
        let count = min(rows.count, window.limit)
        let edge = count == window.limit ? visible.last?.notes.last?.path : nil
        let files = visibleFiles
        // Changing the binding to nil rebuilds the list at the top on mode changes.
        return List(selection: selection) {
            if columnSpace == .full && !hasTabletHeading {
                LibraryCollectionHeader(title: title, count: rows.count + files.count,
                                        tablet: tablet, collapsed: $collapsed)
            }
            if showsFilter { filter.frame(minHeight: 44).selectionDisabled() }
            ForEach(groups, id: \.date) { group in day(group, headings: headings, edge: edge, count: count) }
            if !files.isEmpty {
                Section(tr("mobile.native.files")) {
                    ForEach(files) { file in
                        DeferredListRow { fileRow(file).frame(minHeight: 44) }.selectionDisabled()
                    }
                }
            }
        }
        .listStyle(.plain)
        .environment(\.defaultMinListRowHeight, tablet ? 18 : 30)
        .toolbar {
            if hasTabletHeading && !editMode.isEditing {
                TabletCollectionHeading(title: title, count: rows.count + files.count)
            }
        }
        .motionProbe(.list)
        .overlay {
            if groups.first?.notes.isEmpty != false && files.isEmpty {
                NoteListEmptyState(query: $query)
            }
        }
        .id(model.scope)
        .animation(reducedMotion ? nil : .snappy, value: animationOrder(groups))
    }

    // Replacing a blank draft keeps the same visual slot. ForEach and selection still use real file paths.
    private func animationOrder(_ groups: [NoteDay]) -> [String?] {
        let editor = tablet ? model.displayedEditor : nil
        let draftPath = editor?.pristine == true ? editor?.note.path : nil
        return groups.flatMap(\.notes).map { $0.path == draftPath ? nil : $0.path }
    }

    @ViewBuilder private var collection: some View {
        Group {
            if case .neighborhood(let path) = model.scope, let source = model.library[path] {
                neighborhood(source)
            } else if let board = model.board {
                VStack(spacing: 0) {
                    if showsFilter { filter.padding(.horizontal) }
                    KanbanBoard(layout: board, notes: filtered(model.listRows))
                        .id(model.scope)
                }
            } else if tablet {
                NoteListArrows(enabled: acceptsArrows, window: $window, mode: $editMode, selection: selection,
                               paths: { orderedRows.map(\.path) }, content: list)
            } else {
                list
            }
        }
    }

    var body: some View {
        ScrollViewReader { reader in
            collection.onChange(of: heldPath) {
                // After the checkboxes settle, scroll only if reflow hid the pressed row.
                if let path = heldPath {
                    reader.scrollTo(path)
                    heldPath = nil
                }
            }
        }
        .pullToSync(model)
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if !toolbarControls {
                LibraryBar(filtering: $searching, query: $query, selection: selectionBar, tablet: tablet)
            }
        }
        .navigationTitle(showsInlineTitle ? title : "")
        .toolbarRole(.editor)
        .navigationBarTitleDisplayMode(canSelect ? .inline : .large)
        .toolbar {
            if editMode.isEditing { selectionActions } else { actions }
        }
        .environment(\.editMode, $editMode)
        .sensoryFeedback(.selection, trigger: marked.paths.count) { previous, current in current > previous }
        .modifier(ListSearchVisibility(searching: $searching))
        .modifier(SelectionMovePresentation(moving: $moving, selected: { selected }, finish: finish))
        .modifier(TabletListTracking(tablet: tablet, query: $query, sortByTitle: sortByTitle))
        .onChange(of: model.scope) { resetList() }
        .onChange(of: model.active?.id) { resetList() }
        .sheet(isPresented: $customizing) { PrimaryListSettings(scope: model.scope).workspaceSheet() }
        .defersVaultChange(while: presentingSheet || deletion != nil)
        .sheet(item: $editingType) { TypeEditor(draft: $0).workspaceSheet() }
        .onChange(of: model.showArchived) { resetList() }
        .onChange(of: searching) { if !searching { query = "" } }
        .onChange(of: query) {
            window = LibraryWindow()
            swipes.reset()
        }
        .onChange(of: editMode.isEditing) { swipes.reset() }
        .sheet(item: $editingView) { SavedViewEditor(view: $0).workspaceSheet() }
    }

    private var toolbarControls: Bool { columnSpace == .toolbar && !searching && !editMode.isEditing }
    private var hasTabletHeading: Bool { tablet && textSize <= .xLarge && canSelect && model.selectedType == nil }
    private var showsInlineTitle: Bool { !hasTabletHeading && (!canSelect || collapsed || columnSpace != .full) }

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
        let library = model.displayedLibrary
        let catalog = model.typeCatalog(in: library)
        let counts = library.scopeCounts(model.scope, catalog: catalog, pending: model.pendingRows)
        let archived = Binding(get: { model.showArchived }, set: { model.show(model.scope, archived: $0) })
        return CollectionArchiveFilter(counts: counts, archived: archived)
    }

    private func row(_ note: Note) -> some View {
        NoteSwipeRow(note: note, tablet: tablet, selecting: editMode.isEditing, swipes: swipes,
                     canMoveFavorite: model.scope == .favorites && !sortByTitle && !searching && query.isEmpty,
                     openNote: { if !editMode.isEditing { model.open(note) } },
                     select: canSelect ? { select(note) } : nil, perform: { perform($0, on: note) })
        .modifier(NoteDeletionDialog(deletion: $deletion, source: .row(note.path), finish: finish))
    }

    private func perform(_ action: SwipeChoice, on note: Note) {
        guard !editMode.isEditing else { return }
        switch action {
        case .favorite, .unfavorite:
            model.state.telemetry.capture(.swipe(.favorite))
            model.flag(note, "_favorite", enabled: action == .favorite)
        case .delete:
            model.state.telemetry.capture(.swipe(.delete))
            deletion = NoteListDeletion(note, in: model)
        case .archive, .restore, .organize:
            if canSelect { swipes.confirm(note, in: visibleGroups(orderedRows)) }
            let inbox = action == .organize
            model.state.telemetry.capture(.swipe(inbox ? .organize : .archive))
            model.flag(note, inbox ? "_organized" : "_archived", enabled: action != .restore)
        }
    }

    private func select(_ note: Note) {
        guard canSelect, model.canOrganizeSelection, !editMode.isEditing else { return }
        withAnimation(reducedMotion ? nil : .snappy) {
            marked = MarkedNotes(selecting: note)
            editMode = .active
        } completion: {
            if editMode.isEditing && marked.paths.contains(note.path) { heldPath = note.path }
        }
    }

    @ToolbarContentBuilder private var actions: some ToolbarContent {
        if showsInlineTitle, let section = model.selectedType {
            ToolbarItem(placement: .principal) {
                TypeCollectionTitle(section: section) { editingType = section.draft }
            }
        }
        if toolbarControls { CompactLibraryActions(model: model) }
        ToolbarItem(placement: .topBarTrailing) { more }
    }
}

private extension NoteList {
    func resetList() {
        collapsed = false
        swipes.reset()
        searching = false
        query = ""
        window = LibraryWindow()
        customizing = false
        finish()
    }

    func neighborhood(_ source: Note) -> some View {
        NeighborhoodList(source: source, query: query, sortByTitle: sortByTitle) { note in
            if !model.pendingRows.state(of: note).removed {
                DeferredListRow { row(note) }.listRowInsets(EdgeInsets())
            }
        }
            .id(model.scope)
            .motionProbe(.list)
    }

    var visibleFiles: [AssetReference] {
        guard !editMode.isEditing, !model.showArchived else { return [] }
        let paths: [String]
        switch model.scope {
        case .all: paths = model.assetExclusions.visible(model.assets, including: model.listPreferences.files.includes)
        case .folder(let name): paths = model.assets.filter { $0.hasPrefix(name + "/") }
        default: return []
        }
        let matches = paths.filter { query.isEmpty || $0.localizedCaseInsensitiveContains(query) }
        return matches.compactMap(AssetReference.init).filter { !$0.metadata }
    }

    func fileRow(_ file: AssetReference) -> some View {
        Button { model.linkedAsset = file } label: {
            HStack(spacing: 12) {
                Image(phosphor: file.icon).foregroundStyle(.tint)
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
    func finish() {
        withAnimation(reducedMotion ? nil : .snappy) {
            marked = MarkedNotes()
            editMode = .inactive
        }
    }

    func apply(_ action: VaultBulkAction) {
        guard let vault = model.active?.id, let target = marked.admission(for: selected, vault: vault) else { return }
        model.schedule(ListWrite(edit: .bulk(target, action), completion: finish))
    }

    @ToolbarContentBuilder var selectionActions: some ToolbarContent {
        ToolbarItem(placement: .principal) {
            SelectionSummary(marked: $marked, notes: orderedRows, count: selected.count)
        }
        ToolbarItem(placement: .topBarTrailing) { Button(tr("common.done"), action: finish) }
    }

    var selectionBar: SelectionBar? {
        guard editMode.isEditing else { return nil }
        let paths = selected
        let restoring = !paths.isEmpty && paths.allSatisfy { model.library[$0]?.archived == true }
        let dialog = NoteDeletionDialog(deletion: $deletion, source: .selection, finish: finish)
        let request = model.active.flatMap { marked.admission(for: paths, vault: $0.id) }
        return SelectionBar(moving: $moving, request: request, restoring: restoring, finish: finish,
                            apply: apply, confirmation: dialog) {
            deletion = NoteListDeletion(marked, order: selected, in: model, stale: finish)
        }
    }

    @ViewBuilder var sorting: some View {
        if let current = model.currentView {
            if current.editable {
                Button(tr("sidebar.action.editView"), phosphor: "sliders-horizontal") { editingView = current }
            }
        } else if model.board == nil && (model.selectedType?.definition?.sort ?? "").isEmpty {
            let order = model.scope == .favorites ? "mobile.native.favoriteOrder" : "noteList.sort.modified"
            Picker(tr("noteList.title.notes"), selection: $sortByTitle) {
                Text(tr(order)).tag(false)
                Text(tr("noteList.sort.title")).tag(true)
            }
        }
    }

    var more: some View {
        Menu {
            Button(tr("mobile.native.filter"), phosphor: "funnel-simple") { searching = true }
                .accessibilityIdentifier("library.filter")
            if canSelect && !model.listRows.isEmpty {
                Button(tr("menu.edit"), phosphor: "list-checks") {
                    withAnimation(reducedMotion ? nil : .snappy) { editMode = .active }
                }
                .accessibilityIdentifier("library.edit")
            }
            Button(tr("sidebar.action.createFolder"), phosphor: "folder-plus") {
                model.fileAction = .createFolder(model.currentFolder)
            }
            if model.scope == .all || model.scope == .inbox {
                Button(tr("mobile.native.listSettings"), phosphor: "sliders-horizontal") { customizing = true }
                    .accessibilityIdentifier("library.customize")
            }
            if let section = model.selectedType {
                Button(tr("menu.edit"), phosphor: "sliders-horizontal") { editingType = section.draft }
            }
            sorting
            Button(tr("command.note.newType"), phosphor: "tag") { model.presented = .newType }
            Button(tr("command.note.undo"), phosphor: "arrow-u-up-left") { model.undo() }
                .disabled(model.lastOperation?.canUndo != true)
            Button(tr("command.note.redo"), phosphor: "arrow-u-up-right") { model.undo(redo: true) }
                .disabled(model.lastOperation?.canRedo != true)
            Divider()
            Button(tr("settings.title"), phosphor: "gear-six") { model.presented = .settings }
        } label: {
            PhosphorMark("dots-three", size: 25)
                .frame(minWidth: 44, minHeight: 44)
                .motionProbe(.menu)
        }
        .accessibilityLabel(tr("editor.toolbar.moreActions"))
        .accessibilityIdentifier("library.more")
    }
}
