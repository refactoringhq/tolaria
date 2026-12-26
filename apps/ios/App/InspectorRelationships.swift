import SwiftUI

struct InspectorRelationshipForm: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    let editor: EditorSession
    @State private var key: String
    @State private var query = ""
    @State private var failed = false
    @FocusState private var focus: Input?

    private enum Input { case key, query }

    init(editor: EditorSession, initialKey: String) {
        self.editor = editor
        _key = State(initialValue: initialKey)
    }

    var body: some View {
        let relationships = RelationshipEditor(source: editor.note, links: model.referenceLinks)
        let valid = relationships.snapshot.canAddRelationship(key)
        Form {
            Section {
                TextField(tr("inspector.relationship.name"), text: $key)
                    .focused($focus, equals: .key)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.next)
                    .onSubmit { focus = .query }
                    .accessibilityIdentifier("inspector.relationship.key")
                if focus == .key || key.isEmpty { suggestions(relationships) }
            } footer: {
                if !key.isEmpty && !valid { Text(tr("workspace.action.nameAlreadyExists")).foregroundStyle(.red) }
            }
            Section {
                TextField(tr("inspector.relationship.noteTitle"), text: $query)
                    .focused($focus, equals: .query)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .accessibilityIdentifier("inspector.relationship.target")
            }
            targets(relationships).disabled(!valid || model.syncing || model.busy)
        }
        .navigationTitle(tr("mobile.properties.addRelationships"))
        .navigationBarTitleDisplayMode(.inline)
        .scrollDismissesKeyboard(.interactively)
        .releaseNoteKeyboard(editor)
        .alert(tr("inspector.empty.invalidProperties"), isPresented: $failed) {
            Button(tr("common.done"), role: .cancel) {}
        }
    }

    private func suggestions(_ relationships: RelationshipEditor) -> some View {
        ForEach(relationships.suggestions, id: \.self) { name in
            Button(name) {
                key = name
                focus = .query
            }
        }
    }

    private func targets(_ relationships: RelationshipEditor) -> some View {
        let title = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let match = relationships.links.resolve(title)
        let selected = relationships.selected(key)
        let notes = choices(title, matching: match)
        return Section(tr("noteList.title.notes")) {
            ForEach(notes) { note in
                Button {
                    add(note)
                } label: {
                    InspectorNoteLabel(note: note, linked: selected.contains(note.path))
                }
                .disabled(selected.contains(note.path))
                .accessibilityAddTraits(selected.contains(note.path) ? .isSelected : [])
            }
            if !title.isEmpty && match == nil {
                Button(tr("editor.wikilink.createNote").replacingOccurrences(of: "{title}", with: title)) {
                    model.createRelationship(from: editor) { [key] in
                        try $0.creating(title, for: key, now: Date())
                    }
                }
                .disabled(!relationships.canCreate(title))
                .accessibilityIdentifier("inspector.relationship.create")
            }
        }
    }

    private func choices(_ title: String, matching match: Note?) -> [Note] {
        let notes = title.isEmpty ? Array(model.library.notes.prefix(24)) : model.library.quickOpen(title)
        let ordered = [match].compactMap { $0 } + notes.filter { $0.path != match?.path }
        return ordered.filter { $0.path != editor.note.path }
    }

    private func add(_ target: Note) {
        do {
            guard model.canEditAppearance(editor), editor.finishComposition() else {
                throw WorkspaceFileError.externalChange
            }
            let current = RelationshipEditor(source: editor.currentNote(), links: model.referenceLinks)
            let value = try current.adding(target, for: key)
            let exact = current.snapshot.group(for: key)?.key ?? key
            try editor.change(exact, to: value, kind: .list)
            dismiss()
        } catch {
            failed = true
        }
    }
}

struct InspectorReferences: View {
    @Environment(Workspace.self) private var model
    let editor: EditorSession

    var body: some View {
        let note = editor.note
        let links = model.referenceLinks
        Section {
            if !note.links.isEmpty {
                DisclosureGroup {
                    ForEach(note.links, id: \.self) { target in
                        if let link = InspectorLink("[[" + target + "]]") {
                            InspectorTarget(editor: editor, link: link, links: links)
                        }
                    }
                } label: {
                    counter("editor.formatting.wikilink", icon: "arrow.up.right", count: note.links.count)
                }
            }
            NeighborhoodReader(path: note.path) { result in
                NeighborhoodReferences(groups: result?.references ?? []) { reference in
                    Button {
                        editor.inspector = false
                        model.open(reference)
                    } label: { InspectorNoteLabel(note: reference) }
                    .disabled(model.busy)
                }
            }
        }
    }

    private func counter(_ key: String, icon: String, count: Int) -> some View {
        LabeledContent {
            Text(count, format: .number).monospacedDigit()
        } label: { Label(tr(key), systemImage: icon) }
    }

}

struct InspectorTarget: View {
    @Environment(Workspace.self) private var model
    let editor: EditorSession
    let link: InspectorLink
    let links: NeighborhoodLinks
    var relationship: (group: InspectorRelationship, index: Int)?

    var body: some View {
        let matches = links.candidates(link.target)
        if matches.count == 1, let note = matches.first {
            navigate(note, alias: link.display == link.target ? nil : link.display)
        } else if !matches.isEmpty {
            Menu {
                ForEach(matches) { note in navigate(note) }
            } label: {
                Label(link.display, systemImage: "list.bullet")
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .disabled(model.busy)
        } else {
            let title = String(link.target.prefix { $0 != "#" })
            Button {
                model.createRelationship(from: editor) { [relationship, link] current in
                    if let relationship {
                        return try current.resolving(relationship.group, at: relationship.index, now: Date())
                    }
                    return try current.resolvingBodyLink(link, now: Date())
                }
            } label: {
                Label(link.display, systemImage: "plus.circle")
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .disabled(title.isEmpty || model.busy || model.syncing)
            .accessibilityHint(tr("inspector.relationship.createAndOpen"))
        }
    }

    private func navigate(_ note: Note, alias: String? = nil) -> some View {
        Button {
            editor.inspector = false
            model.open(note)
        } label: { InspectorNoteLabel(note: note, alias: alias) }
        .disabled(model.busy)
    }
}

private struct InspectorNoteLabel: View {
    let note: Note
    var alias: String?
    var linked = false

    var body: some View {
        HStack(spacing: 10) {
            TypeBadge(name: note.type)
            VStack(alignment: .leading, spacing: 2) {
                Text(alias ?? note.title).lineLimit(2)
                Text(note.path).font(.caption).foregroundStyle(.secondary).lineLimit(1).truncationMode(.middle)
            }
            Spacer()
            if linked { Image(systemName: "checkmark").accessibilityHidden(true) }
        }
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}
