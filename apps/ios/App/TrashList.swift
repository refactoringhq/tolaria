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
    let tablet: Bool

    private var toolbarTitle: Bool { tablet && textSize <= .xLarge }

    private var rows: [TrashItem] {
        let result = query.isEmpty ? entries : entries.filter { $0.path.localizedCaseInsensitiveContains(query) }
        return ascending ? Array(result.reversed()) : result
    }

    var body: some View {
        Group {
            if failed {
                TrashFailure(retry: load)
            } else if loaded {
                list
            } else {
                ProgressView()
            }
        }
        .navigationTitle(collapsed ? tr("mobile.native.trash") : "")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarRole(.editor)
        .toolbar {
            if toolbarTitle {
                TabletCollectionHeading(title: tr("mobile.native.trash"), count: rows.count)
            }
            ToolbarItem(placement: .topBarTrailing) { more }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            LibraryBar(filtering: $filter, query: $query, selection: nil, tablet: tablet)
        }
        .modifier(TabletListTracking(tablet: tablet, query: .constant(""), sortByTitle: false))
        .task(id: model.busy) { if !model.busy { await load() } }
        .refreshable { await load() }
    }

    private var list: some View {
        let groups = Dictionary(grouping: rows) { Calendar.current.startOfDay(for: $0.removed) }
        let days = groups.keys.sorted { ascending ? $0 < $1 : $0 > $1 }
        let headings = LibraryDatePolicy().headings(for: days, tablet: tablet)
        return List {
            if !toolbarTitle {
                LibraryCollectionHeader(title: tr("mobile.native.trash"), count: rows.count, tablet: tablet,
                                        collapsed: $collapsed)
            }
            if entries.isEmpty {
                empty
                    .listRowSeparator(.hidden)
            }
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

    private var more: some View {
        Menu {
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
