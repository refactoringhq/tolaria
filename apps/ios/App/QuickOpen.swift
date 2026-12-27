import SwiftUI

struct QuickOpen: View {
    @Environment(Workspace.self) private var model
    @State private var local = false
    @State private var filters: [QuickOpenFilter] = []

    var body: some View {
        let title = scopeTitle
        let scoped = local && title != nil
        let restricted = scoped || !filters.isEmpty
        let options = QuickOpenOptions(notes: scoped ? model.listRows : model.library.notes,
                                       filters: filters, collectPaths: restricted)
        let header = QuickOpenHeader(scopeTitle: title, choices: options.choices, local: $local, filters: $filters)
        QuickOpenResults(within: restricted ? options.paths : nil, header: header)
    }

    private var scopeTitle: String? {
        guard model.scope != .all, model.scope != .archive, !model.showArchived else { return nil }
        return model.currentView?.name ?? model.selectedType?.label ?? model.scope.title
    }
}

private struct QuickOpenResults: View {
    @Environment(Workspace.self) private var model
    @Environment(\.verticalSizeClass) private var height
    let within: Set<String>?
    let header: QuickOpenHeader
    @State private var query = ""
    @State private var searchPresented = true
    @State private var cursor: Int?

    var body: some View {
        Group {
            if UIDevice.current.userInterfaceIdiom == .phone {
                results
                    .toolbar(.hidden, for: .navigationBar)
                    .safeAreaInset(edge: .bottom, spacing: 0) {
                        QuickOpenBar(query: $query, submit: submit, cancel: { model.presented = nil },
                                     removeFilter: removeLastFilter)
                    }
            } else {
                results
                    .searchable(text: $query, isPresented: $searchPresented,
                                placement: .navigationBarDrawer(displayMode: .always),
                                prompt: tr("noteList.searchAction"))
                    .autocorrectionDisabled()
                    .textInputAutocapitalization(.never)
                    .onSubmit(of: .search) { submit(query) }
                    .navigationTitle(tr("menu.file.quickOpen"))
            }
        }
        .onAppear { model.state.telemetry.capture(.searchUsed) }
    }

    private var results: some View {
        let matches = searchResults
        let paths = matches.map(\.path)
        return ScrollViewReader { reader in
            List {
                if height == .compact {
                    header.listRowInsets(EdgeInsets()).listRowSeparator(.hidden)
                }
                if query.folded.isEmpty && within == nil { recent }
                ForEach(matches.indices, id: \.self) { index in
                    let selected = index == (cursor ?? 0)
                    result(matches[index])
                        .accessibilityAddTraits(selected ? .isSelected : [])
                        .id(paths[index])
                        .listRowBackground(Group {
                            if selected && (cursor != nil || !query.folded.isEmpty) {
                                RoundedRectangle(cornerRadius: 13)
                                    .fill(Color.accentColor.opacity(0.11))
                                    .padding(.horizontal, 7)
                            }
                        })
                }
                if matches.isEmpty { empty }
            }
            .listStyle(.plain)
            .scrollDismissesKeyboard(.interactively)
            .safeAreaInset(edge: .top, spacing: 0) {
                if height != .compact { header }
            }
            .onChange(of: query) {
                cursor = nil
                if !query.folded.isEmpty, let path = paths.first { reader.scrollTo(path, anchor: .top) }
            }
            .onChange(of: within) { cursor = nil }
            .onChange(of: cursor) { _, value in
                if let value, paths.indices.contains(value) { reader.scrollTo(paths[value]) }
            }
        }
        .resultKeys(selection: $cursor, count: matches.count, searchPresented: searchPresented) {
            model.presented = nil
        }
    }

    private func removeLastFilter() {
        if !header.filters.isEmpty { header.filters.removeLast() }
    }

    private func submit(_ text: String) {
        let current = model.library.destinations(text, recent: model.recents, within: within)
        let index = text == query ? cursor ?? 0 : 0
        if current.indices.contains(index) { open(current[index], search: text) }
    }

    private var searchResults: [NoteLink.Destination] {
        model.library.destinations(query, recent: model.recents, within: within)
    }

    private func open(_ destination: NoteLink.Destination, search: String) {
        switch destination {
        case .note(let note):
            model.open(note, query: search)
        case .asset(let file):
            let vault = model.active?.id
            model.pendingCommand = { [weak model] in
                guard let model, model.active?.id == vault, model.presented == nil,
                      model.assets.contains(file.path) else { return }
                model.recents.remember(query: search, path: file.path)
                model.linkedAsset = file
            }
            model.presented = nil
        }
    }

    @ViewBuilder private var empty: some View {
        if within != nil {
            VStack(spacing: 12) {
                PhosphorMark("magnifying-glass", size: 32).foregroundStyle(.secondary)
                Text(tr("noteList.noResults")).font(.headline)
                Button(tr("sidebar.nav.allNotes")) {
                    header.local = false
                    header.filters = []
                }
                .buttonStyle(.bordered)
                .accessibilityIdentifier("search.broaden")
            }
            .padding(.vertical, 16)
            .frame(maxWidth: .infinity)
            .listRowSeparator(.hidden)
        } else if !query.folded.isEmpty {
            ContentUnavailableView.search(text: query)
            Button(tr("noteList.quickOpenCreate").replacingOccurrences(of: "{title}", with: query),
                   systemImage: "plus") {
                model.create(title: query.trimmingCharacters(in: .whitespacesAndNewlines))
            }
        }
    }

    @ViewBuilder private var recent: some View {
        if !model.recents.queries.isEmpty {
            Section(tr("noteList.recentSearches")) {
                ForEach(model.recents.queries, id: \.self) { previous in
                    Button(previous, systemImage: "clock") { query = previous }
                }
            }
        }
    }

    private func result(_ item: NoteLink.Destination) -> some View {
        Button {
            open(item, search: query)
        } label: {
            VStack(alignment: .leading, spacing: 5) {
                switch item {
                case .note(let note):
                    NoteRow(note: note, tablet: UIDevice.current.userInterfaceIdiom == .pad, highlight: highlighted)
                case .asset(let file):
                    HStack(spacing: 12) {
                        Image(systemName: file.icon).foregroundStyle(.tint)
                        Text(highlighted(item.title)).font(.headline).lineLimit(1).truncationMode(.middle)
                    }
                }
                if !query.folded.isEmpty || !item.path.isMarkdownPath {
                    Text(item.path).font(.caption).foregroundStyle(.secondary)
                        .lineLimit(1).truncationMode(.middle).padding(.leading, 34)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text("\(item.title), \(item.path)"))
        .listRowInsets(EdgeInsets(top: 14, leading: 18, bottom: 14, trailing: 18))
    }

    private func highlighted(_ text: String) -> AttributedString {
        var rendered = AttributedString(text)
        for word in query.split(whereSeparator: \.isWhitespace) {
            if let range = rendered.range(of: String(word), options: [.diacriticInsensitive, .caseInsensitive]) {
                rendered[range].backgroundColor = .yellow.opacity(0.32)
            }
        }
        return rendered
    }
}
