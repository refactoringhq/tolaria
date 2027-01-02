import SwiftUI

struct TrashList: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var entries = [TrashItem]()
    @State private var loaded = false
    @State private var failed = false
    @State private var collapsed = false
    @State private var filter = false
    @State private var query = ""
    @State private var ascending = false
    @State private var revision = UUID()
    @State private var index: TrashSearchIndex?
    @State private var selection: TrashSelection?
    let tablet: Bool

    private var toolbarTitle: Bool { tablet && textSize <= .xLarge }
    private var title: String { tr(filter ? "mobile.native.quickFind" : "mobile.native.trash") }
    private var searchRevision: UUID? {
        filter && !query.folded.isEmpty && !entries.isEmpty && !model.busy ? revision : nil
    }
    private var indexing: Bool { searchRevision != nil && index == nil }

    private var rows: [TrashItem] {
        let result = (index ?? TrashSearchIndex()).matching(query, in: entries)
        return ascending ? Array(result.reversed()) : result
    }

    var body: some View {
        let results = rows
        Group {
            if failed {
                TrashFailure(retry: load)
            } else if loaded {
                list(results)
            } else {
                ProgressView()
            }
        }
        .navigationTitle(collapsed ? title : "")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarRole(.editor)
        .toolbar {
            if toolbarTitle {
                TabletCollectionHeading(title: title, count: results.count)
            }
            ToolbarItem(placement: .topBarTrailing) { more(results) }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            LibraryBar(filtering: $filter, query: $query, selection: nil, tablet: tablet, beginSearch: {
                filter = true
            })
        }
        .modifier(TabletListTracking(tablet: tablet, query: .constant(""), sortByTitle: false))
        .task(id: model.busy) { if !model.busy { await load() } }
        .task(id: searchRevision) { await indexTrash() }
        .onChange(of: model.presented == .search) { if model.presented == .search { endSearch() } }
        .onChange(of: results) { followResults(results) }
        .sheet(item: $selection) { TrashSelectionSheet(selection: $0).workspaceSheet() }
        .refreshable { await load() }
    }

    private func list(_ rows: [TrashItem]) -> some View {
        let groups = Dictionary(grouping: rows) { Calendar.current.startOfDay(for: $0.removed) }
        let days = groups.keys.sorted { ascending ? $0 < $1 : $0 > $1 }
        let headings = LibraryDatePolicy().headings(for: days, tablet: tablet)
        return List {
            if !toolbarTitle {
                LibraryCollectionHeader(title: title, count: rows.count, tablet: tablet,
                                        collapsed: $collapsed)
            }
            if filter { searchScope }
            if rows.isEmpty { emptyResults }
            ForEach(days, id: \.self) { date in
                if let heading = headings[date] { LibraryDate(heading: heading, tablet: tablet) }
                ForEach(groups[date] ?? []) { item in
                    DeletedNoteRow(item: item, tablet: tablet)
                        .listRowInsets(EdgeInsets())
                        .listRowSeparator(.hidden)
                        .listRowBackground(Color.clear)
                }
            }
        }
        .listStyle(.plain)
        .environment(\.defaultMinListRowHeight, tablet ? 18 : 30)
        .scrollDismissesKeyboard(.interactively)
    }

    @ViewBuilder private var emptyResults: some View {
        if entries.isEmpty {
            empty.listRowSeparator(.hidden)
        } else if !indexing {
            PhosphorUnavailable(tr("noteList.noResults"), phosphor: "magnifying-glass")
                .listRowSeparator(.hidden)
        }
    }

    private var searchScope: some View {
        VStack(spacing: 10) {
            Picker(tr("mobile.native.searchTrash"), selection: Binding(get: { true }, set: { local in
                if !local {
                    endSearch()
                    model.presented = .search
                }
            })) {
                Text(tr("sidebar.nav.allNotes")).tag(false)
                Text(tr("mobile.native.trash")).tag(true)
            }
            .pickerStyle(.segmented)
            .accessibilityIdentifier("trash.scope")
            if indexing { ProgressView() }
            if index?.partial == true {
                Text(tr("mobile.native.trashSearchPartial")).font(.footnote).foregroundStyle(.secondary)
            }
        }
        .listRowSeparator(.hidden)
    }

    private func endSearch() {
        index = nil
        query = ""
        filter = false
    }

    private func indexTrash() async {
        guard let source = searchRevision, let operations = model.operations else { index = nil; return }
        guard let snapshot = try? await TrashSearchIndex.read(entries, load: { try await operations.trashNote($0) }),
              !Task.isCancelled, source == searchRevision, operations === model.operations else { return }
        index = snapshot
    }

    private func followResults(_ results: [TrashItem]) {
        guard tablet, !model.busy, model.browsingTrash, selection == nil else { return }
        if let current = model.trashedNote, results.contains(current) { return }
        if let first = results.first {
            model.openTrashPreview(first)
        } else {
            model.pages = [.trash]
        }
    }

    private var empty: some View {
        VStack(spacing: 16) {
            PhosphorUnavailable(tr("mobile.native.trashEmpty"), phosphor: "trash", tint: .secondary,
                                description: Text(tr("mobile.native.trashHint")))
            Button(tr("mobile.native.seeAllNotes")) { model.show(.all) }
                .buttonStyle(.borderedProminent)
                .accessibilityIdentifier("trash.all")
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 56)
    }

    private func more(_ results: [TrashItem]) -> some View {
        Menu {
            Button(tr("mobile.native.selectNotes"), phosphor: "check-circle") {
                selection = TrashSelection(results)
            }
            .disabled(!model.canApplySelection || indexing || results.isEmpty || failed)
            Button(tr("mobile.native.quickFind"), phosphor: "magnifying-glass") {
                endSearch()
                model.presented = .search
            }
            Button(tr(ascending ? "noteList.sort.descending" : "noteList.sort.ascending"),
                   phosphor: ascending ? "sort-descending" : "sort-ascending") { ascending.toggle() }
            Button(tr("command.note.undo"), phosphor: "arrow-u-up-left") { model.undo() }
                .disabled(model.lastOperation?.canUndo != true)
            Button(tr("command.note.redo"), phosphor: "arrow-u-up-right") { model.undo(redo: true) }
                .disabled(model.lastOperation?.canRedo != true)
            Button(tr("settings.title"), phosphor: "gear-six") { model.presented = .settings }
        } label: {
            PhosphorMark("dots-three", size: 25).toolbarHitArea()
        }
        .accessibilityLabel(tr("editor.toolbar.moreActions"))
        .accessibilityIdentifier("trash.more")
    }

    private func load() async {
        guard let operations = model.operations else { return }
        do {
            let items = try await operations.trashItems()
            guard !Task.isCancelled, model.operations === operations, model.browsingTrash else { return }
            revision = UUID()
            index = nil
            entries = items
            loaded = true
            failed = false
            if let selected = model.trashedNote, !items.contains(selected) {
                model.pages = [.trash]
            }
            if tablet, model.trashedNote == nil, let first = rows.first {
                model.openTrashPreview(first)
            }
        } catch {
            if !Task.isCancelled { failed = true }
        }
    }
}

private struct DeletedNoteRow: View {
    @Environment(Workspace.self) private var model
    @State private var note: Note?
    @State private var restore = false
    let item: TrashItem
    let tablet: Bool

    private var selected: Bool { tablet && model.trashedNote == item }

    var body: some View {
        Button { model.openTrashPreview(item) } label: {
            row
                .padding(.horizontal, tablet ? 11 : 20)
                .padding(.vertical, tablet ? 11 : 9)
                .background(selected ? Color.accentColor.opacity(0.10) : .clear,
                            in: RoundedRectangle(cornerRadius: 13))
                .padding(.horizontal, tablet ? 10 : 0)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("trash.note." + item.path)
        .accessibilityAddTraits(selected ? .isSelected : [])
        .swipeActions { restoreButton.tint(.teal) }
        .contextMenu { restoreButton }
        .accessibilityActions { restoreButton }
        .modifier(TrashRestore(item: item, requested: $restore))
        .task(id: item.id) {
            let snapshot = try? await model.operations?.trashNote(item)
            if !Task.isCancelled { note = snapshot }
        }
    }

    private var restoreButton: some View {
        Button(tr("window.restore"), phosphor: "arrow-counter-clockwise") { restore = true }
            .disabled(model.busy || model.syncing)
    }

    private var row: some View {
        HStack(alignment: .top, spacing: tablet ? 9 : 10) {
            NoteIcon(value: note?.noteIcon, fallbackType: note?.type)
                .frame(width: 22, height: 22)
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(verbatim: note?.title ?? (item.path as NSString).lastPathComponent.stem)
                        .modifier(LibraryText(.title, tablet: tablet))
                        .foregroundStyle(selected ? Color.accentColor : Color.primary)
                        .lineLimit(1)
                    Spacer(minLength: 0)
                    LibraryStamp(date: item.removed)
                        .modifier(LibraryText(.time, tablet: tablet))
                        .foregroundStyle(.libraryDetail)
                }
                Text(verbatim: note?.snippet.nonEmptyTrashExcerpt ?? item.path)
                    .modifier(LibraryText(.preview, tablet: tablet))
                    .foregroundStyle(.libraryDetail)
                    .lineLimit(1)
            }
        }
    }
}

private extension String {
    var nonEmptyTrashExcerpt: String? { isEmpty ? nil : self }
}
