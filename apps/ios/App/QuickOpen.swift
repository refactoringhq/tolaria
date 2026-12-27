import SwiftUI

struct QuickOpen: View {
    @Environment(Workspace.self) private var model
    @State private var query = ""
    @State private var searchPresented = true
    @State private var cursor: Int?

    var body: some View {
        let matches = searchResults
        let paths = matches.map(\.path)
        ScrollViewReader { reader in
            List {
                if query.folded.isEmpty { recent }
                ForEach(matches.indices, id: \.self) { index in
                    let selected = index == (cursor ?? 0)
                    result(matches[index])
                        .accessibilityAddTraits(selected ? .isSelected : [])
                        .id(paths[index])
                        .listRowBackground(selected ? Color.accentColor.opacity(0.13) : Color.clear)
                }
                if !query.folded.isEmpty && matches.isEmpty { create }
            }
            .listStyle(.plain)
            .onChange(of: query) { cursor = nil }
            .onChange(of: cursor) { _, value in
                if let value, paths.indices.contains(value) { reader.scrollTo(paths[value]) }
            }
        }
        .resultKeys(selection: $cursor, count: matches.count, searchPresented: searchPresented) {
            model.presented = nil
        }
        .searchable(text: $query, isPresented: $searchPresented, placement: .navigationBarDrawer(displayMode: .always),
                    prompt: tr("noteList.searchAction"))
        .autocorrectionDisabled()
        .textInputAutocapitalization(.never)
        .onSubmit(of: .search) {
            let current = searchResults
            let index = cursor ?? 0
            if current.indices.contains(index) { open(current[index]) }
        }
        .navigationTitle(tr("menu.file.quickOpen"))
        .onAppear { model.state.telemetry.capture(.searchUsed) }
    }

    private var searchResults: [NoteLink.Destination] {
        model.library.destinations(query, recent: model.recents)
    }

    private func open(_ destination: NoteLink.Destination) {
        switch destination {
        case .note(let note):
            model.open(note, query: query)
        case .asset(let file):
            let search = query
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

    @ViewBuilder private var create: some View {
        ContentUnavailableView.search(text: query)
        Button(tr("noteList.quickOpenCreate").replacingOccurrences(of: "{title}", with: query),
               systemImage: "plus") {
            model.create(title: query.trimmingCharacters(in: .whitespacesAndNewlines))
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
            open(item)
        } label: {
            HStack(spacing: 12) {
                if case .asset(let file) = item {
                    Image(systemName: file.icon).foregroundStyle(.tint).accessibilityHidden(true)
                }
                VStack(alignment: .leading, spacing: 6) {
                    Text(highlighted(item.title)).font(.body.weight(.medium)).lineLimit(1).truncationMode(.middle)
                    if case .note(let note) = item, !query.folded.isEmpty,
                       note.snippet.folded != item.title.folded, note.snippet.folded.contains(query.folded) {
                        Text(highlighted(note.snippet)).font(.subheadline).foregroundStyle(.secondary).lineLimit(2)
                    }
                    Text(item.path).font(.caption).foregroundStyle(.secondary).lineLimit(1).truncationMode(.middle)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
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
