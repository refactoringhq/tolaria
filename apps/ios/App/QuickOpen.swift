import SwiftUI

struct QuickOpen: View {
    @Environment(Workspace.self) private var model
    @State private var query = ""
    @State private var focus = true
    @State private var cursor: Int?

    var body: some View {
        let matches = searchResults
        let paths = matches.map(\.path)
        ScrollViewReader { reader in
            List {
                if query.folded.isEmpty { recent }
                ForEach(matches.indices, id: \.self) { index in
                    result(matches[index])
                        .id(paths[index])
                        .listRowBackground(index == cursor ? Color.accentColor.opacity(0.13) : Color.clear)
                }
                if !query.folded.isEmpty && matches.isEmpty { create }
            }
            .listStyle(.plain)
            .onChange(of: query) { cursor = nil }
            .onChange(of: cursor) { _, value in
                if let value, paths.indices.contains(value) { reader.scrollTo(paths[value]) }
            }
        }
        .resultKeys(selection: $cursor, count: matches.count)
        .searchable(text: $query, isPresented: $focus, placement: .navigationBarDrawer(displayMode: .always),
                    prompt: tr("noteList.searchAction"))
        .onSubmit(of: .search) {
            let current = searchResults
            let index = cursor ?? 0
            if current.indices.contains(index) { model.open(current[index], query: query) }
        }
        .navigationTitle(tr("menu.file.quickOpen"))
        .onAppear { model.state.telemetry.capture(.searchUsed) }
    }

    private var searchResults: [Note] {
        if !query.folded.isEmpty { return model.library.quickOpen(query) }
        let notes = model.recents.paths.compactMap { model.library[$0] }.filter { !$0.archived }
        return notes.isEmpty ? Array(model.library.notes.lazy.filter { !$0.archived }.prefix(8)) : notes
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

    private func result(_ note: Note) -> some View {
        Button {
            model.open(note, query: query)
        } label: {
            VStack(alignment: .leading, spacing: 6) {
                Text(highlighted(note.title)).font(.body.weight(.medium)).lineLimit(1)
                if !query.folded.isEmpty && note.snippet.folded.contains(query.folded) {
                    Text(highlighted(note.snippet)).font(.subheadline).foregroundStyle(.secondary).lineLimit(2)
                }
                Text(note.path).font(.caption).foregroundStyle(.secondary).lineLimit(1).truncationMode(.middle)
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
