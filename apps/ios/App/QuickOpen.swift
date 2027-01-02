import SwiftUI

/// Dimmed backdrop hosting the floating Quick Find card near the top of the
/// current screen so the workspace remains spatially legible behind it.
struct QuickOpenOverlay: View {
    @Environment(Workspace.self) private var model
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduced
    let onDismiss: () -> Void

    var body: some View {
        GeometryReader { proxy in
            ZStack(alignment: .top) {
                Color.black.opacity(scheme == .dark ? 0.56 : 0.34)
                    .background(.ultraThinMaterial.opacity(0.30))
                    .ignoresSafeArea()
                    .onTapGesture { model.presented = nil }
                    .accessibilityHidden(true)
                QuickOpen(maxCardHeight: max(260, min(520, proxy.size.height - 10)))
                    .padding(.horizontal, 14)
                    .padding(.top, 4)
                    .padding(.bottom, 6)
                    .frame(maxWidth: 520)
                    .transition(reduced ? .opacity : .scale(scale: 0.96, anchor: .top).combined(with: .opacity))
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        }
        .workspaceSheet()
        .releaseNoteKeyboard(model.editor)
        .accessibilityAddTraits(.isModal)
        .onDisappear(perform: onDismiss)
    }
}

struct QuickOpen: View {
    @Environment(Workspace.self) private var model
    var maxCardHeight: CGFloat = 520
    @State private var scope = QuickOpenScope.all
    @State private var filters: [QuickOpenFilter] = []

    var body: some View {
        let title = scopeTitle
        let scoped = scope == .collection && title != nil
        let restricted = scoped || !filters.isEmpty
        let options = QuickOpenOptions(notes: scoped ? model.listRows : model.library.notes,
                                       filters: filters, collectPaths: restricted, archived: scope == .archive)
        let header = QuickOpenHeader(scopeTitle: title, choices: options.choices, scope: $scope, filters: $filters)
        QuickOpenResults(within: restricted ? options.paths : nil, header: header, maxCardHeight: maxCardHeight)
    }

    private var scopeTitle: String? {
        guard model.scope != .all, model.scope != .archive, !model.showArchived else { return nil }
        return model.currentView?.name ?? model.selectedType?.label ?? model.scope.title
    }
}

private struct QuickOpenResults: View {
    @Environment(Workspace.self) private var model
    let within: Set<String>?
    let header: QuickOpenHeader
    let maxCardHeight: CGFloat
    @State private var query = ""
    @State private var navigation = QuickFindNavigation()
    @State private var response: QuickFindResults?

    private var cursor: Int? { navigation.cursor(for: request(query)) }

    private var archived: Bool { header.scope == .archive }
    private var resting: Bool { query.folded.isEmpty && within == nil && !archived }

    private func request(_ text: String) -> QuickFindRequest {
        QuickFindRequest(text: text, revision: model.libraryRevision, archived: archived, paths: within)
    }

    var body: some View {
        let target = request(query)
        let matches = searchResults(for: target)
        let paths = matches.map(\.path)
        TolariaCard(cornerRadius: 28) {
            VStack(spacing: 0) {
                QuickOpenBar(query: $query, submit: submit, cancel: { model.presented = nil },
                             removeFilter: removeLastFilter)
                header
                Divider().padding(.horizontal, 14)
                resultList(matches: matches, paths: paths)
            }
            .frame(maxHeight: maxCardHeight)
            .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
        }
        .resultKeys(selection: keySelection, count: QuickFindRanking.limit, searchPresented: true) {
            model.presented = nil
        }
        .onAppear { model.state.telemetry.capture(.searchUsed) }
        .task(id: target) { await search(target) }
        .onChange(of: target) { navigation.reset(for: target) }
    }

    private func resultList(matches: [NoteLink.Destination], paths: [String]) -> some View {
        ScrollViewReader { reader in
            List {
                restingHeader
                matchSection(matches, paths: paths)
                restingFooter
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .scrollDismissesKeyboard(.interactively)
            .overlay { if matches.isEmpty && !resting { empty } }
            .onChange(of: paths) { previous, current in
                let index = cursor ?? 0
                guard !resting, current.indices.contains(index) else { return }
                if !previous.indices.contains(index) || previous[index] != current[index] {
                    reader.scrollTo(current[index], anchor: .top)
                }
            }
            .onChange(of: cursor) { _, value in
                if let value, paths.indices.contains(value) { reader.scrollTo(paths[value]) }
            }
        }
    }

    @ViewBuilder private var restingHeader: some View {
        if resting {
            quickCollectionsStrip
            recentQueries
        }
    }

    @ViewBuilder private var restingFooter: some View {
        if resting { hintFooter }
    }

    @ViewBuilder private func matchSection(_ matches: [NoteLink.Destination], paths: [String]) -> some View {
        if resting && !matches.isEmpty {
            Section(tr("mobile.native.quickFindRecent")) {
                matchRows(matches, paths: paths)
            }
        } else {
            matchRows(matches, paths: paths)
        }
    }

    private var hintFooter: some View {
        Text(tr("mobile.native.quickFindHint"))
            .font(.footnote)
            .foregroundStyle(.secondary)
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
    }

    private func isRowHighlighted(_ selected: Bool) -> Bool {
        selected && (cursor != nil || !query.folded.isEmpty)
    }

    @ViewBuilder private func matchRows(_ matches: [NoteLink.Destination], paths: [String]) -> some View {
        ForEach(matches.indices, id: \.self) { index in
            let selected = index == (cursor ?? 0)
            result(matches[index])
                .accessibilityAddTraits(selected ? .isSelected : [])
                .id(paths[index])
                .listRowBackground(Group {
                    if isRowHighlighted(selected) {
                        RoundedRectangle(cornerRadius: 13, style: .continuous)
                            .fill(Color.accentColor.opacity(0.11))
                            .padding(.horizontal, 8)
                    } else {
                        Color.clear
                    }
                })
        }
    }

    private var quickCollectionsStrip: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                collectionPill(.inbox, icon: "tray")
                collectionPill(.all, icon: "files")
                collectionPill(.archive, icon: "archive-box")
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 6)
        }
        .scrollIndicators(.hidden)
        .listRowInsets(EdgeInsets())
        .listRowBackground(Color.clear)
        .listRowSeparator(.hidden)
    }

    private func collectionPill(_ scope: CollectionScope, icon: String) -> some View {
        let active = model.scope == scope
        return Button {
            model.presented = nil
            model.show(scope)
        } label: {
            HStack(spacing: 6) {
                PhosphorMark(icon, size: 17).foregroundStyle(active ? Color.accentColor : Color.secondary)
                Text(model.sidebarTitle(scope)).font(.subheadline.weight(.medium)).foregroundStyle(.primary)
                if active {
                    PhosphorMark("check", size: 14).foregroundStyle(.tint).accessibilityHidden(true)
                }
            }
            .padding(.horizontal, 12)
            .frame(minHeight: 36)
            .background(active ? Color.accentColor.opacity(0.13) : Color(uiColor: .tertiarySystemFill), in: Capsule())
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(active ? .isSelected : [])
        .accessibilityIdentifier("quickfind.scope." + scope.title)
    }

    private func removeLastFilter() {
        if !header.filters.isEmpty { header.filters.removeLast() }
    }

    private func open(_ destination: NoteLink.Destination, search: String) {
        switch destination {
        case .note(let note):
            model.open(note, query: note.archived ? "" : search)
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
        if awaitingResults(for: request(query)) {
            ProgressView()
        } else if within != nil || archived {
            TolariaEmptyState(tr("noteList.noResults"), phosphor: "magnifying-glass") {
                Button(tr("sidebar.nav.allNotes")) {
                    header.scope = .all
                    header.filters = []
                }
                .buttonStyle(.bordered)
                .accessibilityIdentifier("search.broaden")
            }
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
        } else if !query.folded.isEmpty {
            let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
            let label = tr("noteList.quickOpenCreate").replacingOccurrences(of: "{title}", with: trimmed)
            TolariaEmptyState(tr("noteList.noResults"), phosphor: "magnifying-glass",
                              description: Text(verbatim: trimmed)) {
                Button {
                    model.create(title: trimmed)
                } label: {
                    HStack(spacing: 6) {
                        PhosphorMark("plus", size: 17).foregroundStyle(.white)
                        Text(label)
                    }
                }
                .buttonStyle(.borderedProminent)
            }
        }
    }

    @ViewBuilder private var recentQueries: some View {
        if !model.recents.queries.isEmpty {
            Section(tr("noteList.recentSearches")) {
                ForEach(model.recents.queries, id: \.self) { previous in
                    Button(previous, phosphor: "clock") { query = previous }
                        .listRowBackground(Color.clear)
                }
            }
        }
    }

    private func result(_ item: NoteLink.Destination) -> some View {
        Button {
            open(item, search: query)
        } label: {
            VStack(alignment: .leading, spacing: 4) {
                switch item {
                case .note(let note):
                    NoteRow(note: note, tablet: UIDevice.current.userInterfaceIdiom == .pad, highlight: highlighted,
                            searchExcerpt: response?.request == request(query) ? response?.excerpts[note.path] : nil)
                case .asset(let file):
                    HStack(spacing: 12) {
                        Image(phosphor: file.icon).foregroundStyle(.tint)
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
        .listRowInsets(EdgeInsets(top: 9, leading: 16, bottom: 9, trailing: 16))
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

private extension QuickOpenResults {
    var keySelection: Binding<Int?> {
        Binding(get: { cursor }, set: { next in
            let target = request(query)
            navigation.select(next, for: target)
            if !awaitingResults(for: target) {
                _ = navigation.resolve(target, count: searchResults(for: target).count, complete: true)
            }
        })
    }

    func submit(_ text: String) {
        let target = request(text)
        let matches = searchResults(for: target)
        query = text
        navigation.submit(target)
        let complete = !awaitingResults(for: target)
        if let index = navigation.resolve(target, count: matches.count, complete: complete) {
            open(matches[index], search: text)
        }
    }

    func searchResults(for target: QuickFindRequest) -> [NoteLink.Destination] {
        if target.explicit {
            return response?.request == target ? response?.matches ?? [] : []
        }
        return model.library.destinations("", recent: model.recents, within: within, archived: archived)
    }

    func awaitingResults(for target: QuickFindRequest) -> Bool {
        target.explicit && (response?.request != target || response?.complete != true)
    }

    func search(_ target: QuickFindRequest) async {
        guard target.explicit else { response = nil; return }
        let library = model.library
        do {
            try await Task.sleep(for: .milliseconds(90))
            let first = try await ReaderWork.run { try target.indexed(in: library) }
            guard publish(first), !first.complete else { return }
            let full = try await ReaderWork.run { try first.includingBodies(in: library) }
            _ = publish(full)
        } catch {
            // A new query, revision or scope cancels this immutable snapshot.
        }
    }

    /// Return can arrive while a search is running. Honor only the exact
    /// request that was submitted and only while Quick Find remains open.
    func publish(_ result: QuickFindResults) -> Bool {
        guard !Task.isCancelled, result.request == request(query), model.presented == .search else { return false }
        response = result
        let index = navigation.resolve(result.request, count: result.matches.count, complete: result.complete)
        guard let index else { return true }
        open(result.matches[index], search: result.request.text)
        return false
    }
}
