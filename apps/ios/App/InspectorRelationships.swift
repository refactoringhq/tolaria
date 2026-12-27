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
    let result: Neighborhood?

    var body: some View {
        if let result {
            let incoming = result.references
            backlinks(incoming.first { $0.kind == .backlinks }?.notes ?? [])
            outgoing
            let groups = incoming.filter { $0.kind != .backlinks }
            if !groups.isEmpty {
                Section {
                    NeighborhoodReferences(groups: groups) { reference in
                        jump(to: reference)
                    }
                }
            }
        } else if model.library[editor.note.path] == nil {
            backlinks([])
            outgoing
        } else {
            ProgressView().frame(maxWidth: .infinity)
        }
    }

    private func backlinks(_ notes: [Note]) -> some View {
        Section {
            if notes.isEmpty {
                Text(tr("mobile.properties.noBacklinks"))
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            ForEach(notes) { note in
                jump(to: note)
                    .accessibilityIdentifier("inspector.backlink." + note.path)
            }
        } header: {
            heading("neighborhood.backlinks", count: notes.count)
        }
    }

    @ViewBuilder private var outgoing: some View {
        let targets = editor.note.links
        if !targets.isEmpty {
            let links = model.referenceLinks
            Section {
                ForEach(targets, id: \.self) { target in
                    if let link = InspectorLink("[[" + target + "]]") {
                        InspectorTarget(editor: editor, link: link, links: links)
                    }
                }
            } header: {
                heading("mobile.properties.linksInNote", count: targets.count)
            }
        }
    }

    private func jump(to note: Note) -> some View {
        Button {
            editor.inspector = false
            model.open(note)
        } label: { InspectorNoteLabel(note: note, navigates: true) }
        .buttonStyle(.plain)
        .disabled(model.busy)
    }

    private func heading(_ key: String, count: Int) -> some View {
        Text(verbatim: tr(key) + " · " + count.formatted())
            .font(.subheadline.weight(.semibold))
            .textCase(nil)
    }
}

struct InspectorTarget: View {
    @Environment(Workspace.self) private var model
    let editor: EditorSession
    let link: InspectorLink
    let links: NeighborhoodLinks
    var relationship: (group: InspectorRelationship, index: Int)?

    var body: some View {
        let matches = relationship == nil
            ? links.bodyCandidates(link.target, from: editor.note.path)
            : links.candidates(link.target)
        if matches.count == 1, let note = matches.first {
            navigate(note, alias: link.display == link.target ? nil : link.display)
        } else if !matches.isEmpty {
            Menu {
                ForEach(matches) { note in navigate(note) }
            } label: {
                Label { Text(link.display) } icon: { PhosphorMark("list-bullets") }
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
                Label { Text(link.display) } icon: { PhosphorMark("plus-circle") }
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
        } label: { InspectorNoteLabel(note: note, alias: alias, navigates: true) }
        .buttonStyle(.plain)
        .disabled(model.busy)
    }
}

private struct InspectorNoteLabel: View {
    @Environment(Workspace.self) private var model
    let note: Note
    var alias: String?
    var linked = false
    var navigates = false

    private var needsPath: Bool {
        !navigates || alias != nil || model.library.referenceCandidates(note.title).map(\.path) != [note.path]
    }

    var body: some View {
        HStack(spacing: 10) {
            TypeBadge(name: note.type)
            VStack(alignment: .leading, spacing: 2) {
                Text(alias ?? note.title).lineLimit(2)
                if needsPath {
                    Text(note.path).font(.caption).foregroundStyle(.secondary).lineLimit(1).truncationMode(.middle)
                }
            }
            .foregroundStyle(.primary)
            Spacer(minLength: 0)
            if linked { PhosphorMark("check") }
            if navigates {
                PhosphorMark("caret-right", size: 15)
                    .foregroundStyle(.secondary)
                    .flipsForRightToLeftLayoutDirection(true)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}
