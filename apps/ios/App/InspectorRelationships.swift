import SwiftUI

struct InspectorRelationshipForm: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    let editor: EditorSession
    typealias Selection = (group: InspectorRelationship, index: Int)
    private let selection: Selection?
    @State private var baseline: InspectorBaseline
    @State private var key: String
    @State private var query = ""
    @State private var failed = false
    @FocusState private var focus: Input?

    private enum Input { case key, query }

    init(editor: EditorSession, initialKey: String, selection: Selection? = nil) {
        self.selection = selection
        _baseline = State(initialValue: InspectorBaseline(editor.note.source))
        self.editor = editor
        _key = State(initialValue: initialKey)
    }

    var body: some View {
        let relationships = RelationshipEditor(source: editor.note, links: model.referenceLinks)
        let valid = relationships.snapshot.canAddRelationship(key)
        Form {
            if selection == nil { nameField(relationships, valid: valid) }
            Section {
                TextField(tr("inspector.relationship.noteTitle"), text: $query)
                    .focused($focus, equals: .query)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .accessibilityIdentifier("inspector.relationship.target")
            }
            if let selection, query.isEmpty {
                Button(role: .destructive) {
                    revise(selection, target: nil)
                } label: {
                    Label { Text(tr("common.remove")) } icon: { PhosphorMark("minus-circle") }
                }
                .tint(.red)
                .accessibilityValue(selection.group.links[selection.index].display)
                .accessibilityIdentifier("inspector.relationship.remove")
                .disabled(!model.canEditAppearance(editor))
            }
            targets(relationships).disabled(!valid || !model.canEditAppearance(editor))
        }
        .navigationTitle(selection == nil
                         ? tr("mobile.properties.addRelationships") : InspectorSuggestionRow.title(key))
        .navigationBarTitleDisplayMode(.inline)
        .scrollDismissesKeyboard(.interactively)
        .releaseNoteKeyboard(editor)
        .alert(tr("inspector.empty.invalidProperties"), isPresented: $failed) {
            Button(tr("common.done"), role: .cancel) {}
        }
    }

    private func nameField(_ relationships: RelationshipEditor, valid: Bool) -> some View {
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
        let match = relationships.links.resolve(title) ?? relationships.occupiedDestination(title, for: key)
        let selected = relationships.selected(key)
        let notes = choices(title, matching: match, in: relationships)
        return Section(tr("noteList.title.notes")) {
            ForEach(notes) { note in
                choice(note, linked: selected.contains(note.path), links: relationships.links)
            }
            if selection == nil, !title.isEmpty, match == nil {
                Button(tr("editor.wikilink.createNote").replacingOccurrences(of: "{title}", with: title)) {
                    model.createRelationship(from: editor) { [key] in
                        try $0.creating(title, for: key, now: Date())
                    }
                }
                .disabled(!relationships.canCreate(title, for: key))
                .accessibilityIdentifier("inspector.relationship.create")
            }
        }
    }

    private func choice(_ note: Note, linked: Bool, links: NeighborhoodLinks) -> some View {
        Button {
            if let selection { revise(selection, target: note) } else { add(note) }
        } label: {
            InspectorNoteLabel(note: note, linked: linked)
        }
        .accessibilityIdentifier("inspector.target." + note.path)
        .disabled(linked || links.relationshipPath(to: note) == nil)
        .accessibilityAddTraits(linked ? .isSelected : [])
    }

    private func choices(_ title: String, matching match: Note?, in relationships: RelationshipEditor) -> [Note] {
        let notes = title.isEmpty ? Array(model.library.notes.prefix(24)) : model.library.quickOpen(title)
        let current = selection.flatMap { row in
            let link = row.group.links[row.index]
            return relationships.links.resolve(link.target) ?? relationships.replacementCandidate(for: link, key: key)
        }
        let first = title.isEmpty ? current : match
        let ordered = [first].compactMap { $0 } + notes.filter { $0.path != first?.path }
        return ordered.filter { $0.path != editor.note.path }
    }

    private func revise(_ selection: Selection, target: Note?) {
        guard model.canEditAppearance(editor) else { failed = true; return }
        focus = nil
        model.execute {
            guard model.editor === editor, baseline.matches(editor.source) else {
                throw WorkspaceFileError.externalChange
            }
            let source = editor.currentNote()
            let (group, index) = selection
            guard let target else { return try .removeRelationship(from: source, group: group, index: index) }
            let current = RelationshipEditor(source: source, links: model.referenceLinks)
            let after = try current.replacing(group, at: index, with: target)
            return .revise(path: source.path, before: source.source, after: after)
        } completion: {
            dismiss()
        }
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
    let result: Neighborhood?

    var body: some View {
        if let result {
            let groups = result.references.filter { $0.kind != .backlinks }
            if !groups.isEmpty {
                Section {
                    NeighborhoodReferences(groups: groups) { note in
                        Button {
                            model.editor?.inspector = false
                            model.open(note, linked: true)
                        } label: { InspectorNoteLabel(note: note, navigates: true) }
                        .buttonStyle(.plain)
                        .disabled(model.busy)
                    }
                }
            }
        }
    }
}

struct InspectorTarget: View {
    @Environment(Workspace.self) private var model
    let editor: EditorSession
    let link: InspectorLink
    let links: NeighborhoodLinks
    let relationship: (group: InspectorRelationship, index: Int)
    let edit: () -> Void

    var body: some View {
        let matches = links.candidates(link.target)
        if matches.count == 1, let note = matches.first {
            navigate(note, alias: link.display == link.target ? nil : link.display)
        } else if !matches.isEmpty {
            Menu {
                ForEach(matches) { note in navigate(note) }
            } label: {
                Label { Text(link.display) } icon: { PhosphorMark("list-bullets") }
                    .labelStyle(InspectorLabelStyle())
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .disabled(model.busy)
        } else if let candidate = replacementCandidate {
            Button(action: edit) {
                Label { Text(link.display) } icon: { PhosphorMark("pencil-simple") }
                    .labelStyle(InspectorLabelStyle())
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .accessibilityValue(tr("menu.edit"))
            .accessibilityIdentifier("inspector.relationship.review." + candidate.path)
            .disabled(!model.canEditAppearance(editor))
        } else {
            let title = String(link.target.prefix { $0 != "#" })
            Button {
                model.createRelationship(from: editor) { [relationship] current in
                    try current.resolving(relationship.group, at: relationship.index, now: Date())
                }
            } label: {
                Label { Text(link.display) } icon: { PhosphorMark("plus-circle") }
                    .labelStyle(InspectorLabelStyle())
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .disabled(title.isEmpty || model.busy || model.syncing)
            .accessibilityHint(tr("inspector.relationship.createAndOpen"))
        }
    }

    private var replacementCandidate: Note? {
        let current = RelationshipEditor(source: editor.note, links: links)
        return current.replacementCandidate(for: link, key: relationship.group.key)
    }

    private func navigate(_ note: Note, alias: String? = nil) -> some View {
        Button {
            editor.inspector = false
            model.open(note, linked: true)
        } label: { InspectorNoteLabel(note: note, alias: alias, navigates: true) }
        .accessibilityIdentifier("inspector.relationship.open." + note.path)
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
        Label {
            HStack(spacing: 10) {
                title
                Spacer(minLength: 0)
                if linked { PhosphorMark("check") }
            }
        } icon: {
            NoteIcon(value: note.noteIcon, fallbackType: note.type)
                .foregroundStyle(Phosphor.color(model.definitions[note.type.folded]?.color))
        }
        .labelStyle(InspectorLabelStyle())
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    private var title: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(alias ?? note.title).lineLimit(2)
            if needsPath {
                Text(note.path).font(.caption).foregroundStyle(.secondary).lineLimit(1).truncationMode(.middle)
            }
        }
        .foregroundStyle(.primary)
    }
}

struct InspectorUnlinkButton: View {
    let name: String
    let remove: () -> Void

    var body: some View {
        Button(action: remove) {
            PhosphorMark("x", size: 17)
                .foregroundStyle(.secondary)
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(tr("common.remove"))
        .accessibilityValue(name)
        .accessibilityIdentifier("inspector.relationship.unlink")
    }
}
