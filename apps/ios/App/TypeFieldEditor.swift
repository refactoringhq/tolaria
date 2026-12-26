import SwiftUI

struct TypeFieldRequest: Identifiable {
    let field: TypeField
    var previous: String?
    var id: String { previous ?? "" }
}

struct TypeFieldEditor: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Binding var draft: TypeDraft
    @State private var field: TypeField
    @State private var query = ""
    @FocusState private var focus: Focus?
    private let previous: String?

    private enum Focus { case key, value, target }

    init(draft: Binding<TypeDraft>, request: TypeFieldRequest) {
        _draft = draft
        _field = State(initialValue: request.field)
        previous = request.previous
    }

    private var name: String {
        tr(field.kind == .property ? "inspector.properties.propertyName" : "inspector.relationship.name")
    }

    private var proposed: TypeDraft? {
        var next = draft
        do {
            try next.upsert(field, replacing: previous)
            return next
        } catch { return nil }
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField(name, text: $field.key)
                        .autocorrectionDisabled()
                        .textInputAutocapitalization(.never)
                        .focused($focus, equals: .key)
                        .accessibilityIdentifier("type.field.key")
                    if field.kind == .property || field.placeholder { valueInput }
                }
                if field.kind == .relationship { references }
                if let previous {
                    Button(tr("common.remove"), role: .destructive) {
                        draft.fields.removeAll { $0.key == previous }
                        dismiss()
                    }
                }
            }
            .navigationTitle(name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { actions }
            .scrollDismissesKeyboard(.interactively)
        }
        .releaseNoteKeyboard(model.editor)
        .interactiveDismissDisabled()
    }

    private var valueInput: some View {
        TextField(tr("inspector.properties.valuePlaceholder"), text: $field.value, axis: .vertical)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .focused($focus, equals: .value)
            .accessibilityIdentifier("type.field.value")
    }

    @ViewBuilder private var references: some View {
        if focus == .key {
            Section {
                ForEach(["belongs_to", "related_to", "has"], id: \.self) { key in
                    Button(key) {
                        field.key = key
                        focus = .target
                    }
                }
            }
        }
        if !field.links.isEmpty {
            Section {
                ForEach(Array(field.links.enumerated()), id: \.offset) { index, link in
                    Button {
                        field.links.remove(at: index)
                    } label: {
                        Label(InspectorLink(link)?.display ?? link, systemImage: "minus.circle.fill")
                    }
                    .tint(.red)
                    .accessibilityHint(tr("common.remove"))
                }
            }
        }
        Section(tr("inspector.relationship.noteTitle")) {
            TextField(tr("inspector.relationship.noteTitle"), text: $query)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .focused($focus, equals: .target)
                .accessibilityIdentifier("type.target.query")
            ForEach(targets) { target in
                Button {
                    append(target.link)
                } label: {
                    HStack {
                        Image(systemName: "plus.circle")
                        VStack(alignment: .leading, spacing: 2) {
                            Text(target.label).foregroundStyle(.primary)
                            Text(target.path).font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
                .accessibilityIdentifier("type.target." + target.path)
            }
            if let custom {
                Button(tr("inspector.relationship.add") + " " + custom, systemImage: "link.badge.plus") {
                    append(custom)
                }
            }
        }
    }

    private var targets: [TypeTarget] {
        let options = TypeTarget.choices(in: model.library.notes, excluding: draft.original?.note.path, query: query)
        let selected = Set(field.links.map(\.folded))
        return options.filter { !selected.contains($0.link.folded) }
    }

    private var custom: String? {
        let raw = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !raw.isEmpty else { return nil }
        let wrapped = raw.hasPrefix("[[") ? raw : "[[\(raw)]]"
        guard let link = InspectorLink(wrapped), model.library.resolve(link.target) == nil,
              link.target.folded != draft.normalized.folded else { return nil }
        return wrapped
    }

    private func append(_ link: String) {
        if !field.links.contains(link) { field.links.append(link) }
        query = ""
        focus = .target
    }

    @ToolbarContentBuilder private var actions: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button(tr("common.cancel")) { dismiss() }.keyboardShortcut(.cancelAction)
        }
        ToolbarItem(placement: .confirmationAction) {
            Button(tr("common.done")) {
                guard let proposed else { return }
                draft = proposed
                dismiss()
            }
            .disabled(proposed == nil)
            .accessibilityIdentifier("type.field.done")
        }
    }
}
