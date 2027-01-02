import SwiftUI

struct SavedViewEditor: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var draft: ViewDraft
    @State private var fields = [String]()
    @State private var matches = SavedViewMatches()
    let view: SavedView?

    init(view: SavedView?) {
        self.view = view
        _draft = State(initialValue: view?.draft ?? ViewDraft())
    }

    var body: some View {
        let query = SavedViewMatches.Query(filters: draft.filters, sort: draft.sort, revision: model.libraryRevision)
        NavigationStack {
            Form {
                name
                Section {
                    NavigationLink {
                        RuleGroupEditor(group: $draft.filters, fields: fields, level: 0, matches: matches)
                    } label: {
                        LabeledContent(tr("viewDialog.filtersLabel")) {
                            Text(draft.filters.children.count, format: .number)
                            if !draft.filters.valid { Image(phosphor: "warning") }
                        }
                    }
                    .accessibilityIdentifier("view.filters")
                    NavigationLink {
                        ViewSorting(sort: $draft.sort, fields: fields)
                    } label: {
                        let selected = ViewSort(draft.sort)
                        Label(selected.label, phosphor: selected.descending ? "arrow.down" : "arrow.up")
                    }
                    .accessibilityIdentifier("view.sort")
                    NavigationLink {
                        DisplayFields(selection: $draft.display, fields: fields)
                    } label: {
                        LabeledContent(tr("noteList.properties.showInNoteList")) {
                            Text(draft.display.count, format: .number)
                        }
                    }
                    .accessibilityIdentifier("view.display")
                }
                FilterPreviewSection(matches: matches)
                if let failure = model.failed { Text(tr(failure)).foregroundStyle(.red) }
            }
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle(tr(view == nil ? "viewDialog.title.create" : "viewDialog.title.edit"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { actions }
            .task {
                fields = suggestions
            }
        }
        .task(id: query) { await matches.refresh(draft, notes: model.library.notes) }
        .releaseNoteKeyboard(model.editor)
        .interactiveDismissDisabled(model.busy || draft != (view?.draft ?? ViewDraft()))
    }

    private var name: some View {
        Section {
            HStack {
                SavedViewIcon(draft: draft)
                TextField(tr("viewDialog.nameLabel"), text: $draft.name, prompt: Text(tr("viewDialog.namePlaceholder")))
                    .textInputAutocapitalization(.words)
                    .accessibilityIdentifier("view.name")
            }
            NavigationLink {
                IconPicker(draft: $draft)
            } label: {
                Label(tr("sidebar.action.customizeIconColor"), phosphor: "palette")
            }
        }
    }

    private var suggestions: [String] {
        let custom = model.library.notes.reduce(into: Set(draft.display)) { found, note in
            found.formUnion(note.fields.keys.filter { !$0.hasPrefix("_") })
        }
        let builtin = ["type", "status", "title", "filename", "favorite", "body", "tags"]
        return builtin + custom.subtracting(builtin).sorted { $0.localizedStandardCompare($1) == .orderedAscending }
    }

    @ToolbarContentBuilder private var actions: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button(tr("common.cancel")) { dismiss() }.keyboardShortcut(.cancelAction).disabled(model.busy)
        }
        ToolbarItem(placement: .confirmationAction) {
            Button(tr("common.save")) {
                let snapshot = draft
                model.editViews(make: {
                    try .save(snapshot, replacing: view, in: model.savedViews)
                }, completion: { dismiss() })
            }
            .disabled(!draft.valid || model.busy || model.syncing)
            .accessibilityIdentifier("view.save")
        }
    }
}

struct IconPicker: View {
    @Binding var draft: ViewDraft
    @State private var query = ""
    @ScaledMetric private var size = 46.0

    var body: some View {
        Form {
            Section {
                HStack {
                    SavedViewIcon(draft: draft)
                    TextField(tr("customize.icon"), text: $draft.icon)
                        .autocorrectionDisabled().textInputAutocapitalization(.never)
                }
                ColorPicker(tr("customize.color"), selection: color, supportsOpacity: false)
                Button(tr("common.remove")) {
                    draft.icon = ""
                    draft.color = ""
                }
                .disabled(draft.icon.isEmpty && draft.color.isEmpty)
            }
            Section(tr("customize.icon")) {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: size))]) {
                    ForEach(icons, id: \.self) { name in
                        Button {
                            draft.icon = name
                        } label: {
                            Text(Phosphor.glyph(name))
                                .font(.custom("Phosphor", size: 23, relativeTo: .body))
                                .foregroundStyle(Phosphor.color(draft.color))
                                .frame(width: size, height: size)
                                .background(.tint.opacity(name == draft.icon ? 0.15 : 0), in: .circle)
                        }
                        .buttonStyle(.borderless)
                        .accessibilityLabel(name)
                        .accessibilityAddTraits(name == draft.icon ? .isSelected : [])
                    }
                }
            }
        }
        .searchable(text: $query)
        .navigationTitle(tr("customize.icon"))
    }

    private var icons: [String] {
        Phosphor.icons.keys.filter { query.isEmpty || $0.localizedCaseInsensitiveContains(query) }.sorted()
    }

    private var color: Binding<Color> {
        Binding(get: { Phosphor.color(draft.color) }, set: { value in
            var red: CGFloat = 0
            var green: CGFloat = 0
            var blue: CGFloat = 0
            guard UIColor(value).getRed(&red, green: &green, blue: &blue, alpha: nil) else { return }
            let bytes = [red, green, blue].map { Int((min(max($0, 0), 1) * 255).rounded()) }
            draft.color = "#" + bytes.map { String(format: "%02X", $0) }.joined()
        })
    }
}

private extension ViewSort {
    var label: String {
        if Self.builtIns.contains(field) { return tr("noteList.sort." + field) }
        return field.hasPrefix("property:") ? String(field.dropFirst(9)) : field
    }
}

struct ViewSorting: View {
    @Binding var sort: String
    let fields: [String]

    var body: some View {
        let selected = ViewSort(sort)
        Form {
            Picker(tr("noteList.title.notes"), selection: direction) {
                Text(tr("noteList.sort.ascending")).tag(false)
                Text(tr("noteList.sort.descending")).tag(true)
            }
            .pickerStyle(.segmented)
            Section {
                options(ViewSort.builtIns, current: selected.field)
            }
            Section(tr("inspector.title.properties")) {
                options(fields.map { "property:" + $0 }, current: selected.field)
            }
        }
        .navigationTitle(tr("noteList.sort.by").replacingOccurrences(of: "{label}", with: selected.label))
    }

    private var direction: Binding<Bool> {
        Binding(get: { ViewSort(sort).descending }, set: { value in
            var selected = ViewSort(sort)
            selected.descending = value
            sort = selected.raw
        })
    }

    private func options(_ keys: [String], current: String) -> some View {
        ForEach(keys, id: \.self) { key in
            let item = ViewSort(key)
            Button {
                sort = item.raw
            } label: {
                HStack {
                    Text(item.label).foregroundStyle(.primary)
                    Spacer()
                    if key == current { Image(phosphor: "check") }
                }
                .contentShape(Rectangle())
            }
            .accessibilityAddTraits(key == current ? .isSelected : [])
        }
    }
}

struct DisplayFields: View {
    @Binding var selection: [String]
    let fields: [String]
    @State private var query = ""

    var body: some View {
        List {
            if !selection.isEmpty {
                Section(tr("noteList.properties.showInNoteList")) {
                    ForEach(selection, id: \.self) { key in
                        Button { selection.removeAll { $0 == key } } label: {
                            Label(key, phosphor: "minus-circle")
                        }
                        .tint(.red)
                    }
                    .onMove { from, target in selection.move(fromOffsets: from, toOffset: target) }
                }
            }
            Section(tr("inspector.title.properties")) {
                ForEach(remaining, id: \.self) { key in
                    Button { selection.append(key) } label: {
                        Label(key, phosphor: "plus-circle")
                    }
                }
                if remaining.isEmpty { Text(tr("noteList.properties.noMatches")).foregroundStyle(.secondary) }
            }
        }
        .navigationTitle(tr("noteList.properties.customizeColumns"))
        .searchable(text: $query, prompt: tr("noteList.properties.searchPlaceholder"))
        .environment(\.editMode, .constant(.active))
    }

    private var remaining: [String] {
        fields.filter { key in
            !selection.contains(key) && (query.isEmpty || key.localizedCaseInsensitiveContains(query))
        }
    }
}
