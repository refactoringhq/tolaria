import SwiftUI

struct TypeEditor: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State var draft: TypeDraft
    @State private var activeField: TypeFieldRequest?
    @State private var suggestions = [String]()

    private var title: String {
        draft.original == nil ? tr("sidebar.action.createType") : draft.initialName
    }

    private var error: String? {
        do {
            try draft.validate(in: model.library.notes)
            return nil
        } catch NoteCreationError.invalidType {
            return "save.error.invalidPath"
        } catch {
            return "workspace.action.nameAlreadyExists"
        }
    }

    var body: some View {
        NavigationStack {
            Form {
                identity
                appearance
                defaults
                schema
                if !draft.normalized.isEmpty { TypePreviewSection(draft: draft) }
                if let failure = model.failed { Text(tr(failure)).foregroundStyle(.red) }
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .scrollDismissesKeyboard(.interactively)
            .toolbar { actions }
            .sheet(item: $activeField) { request in
                TypeFieldEditor(draft: $draft, request: request)
            }
            .task {
                suggestions = model.library.notes.reduce(into: Set<String>()) { set, note in
                    set.formUnion(note.fields.keys.filter { !$0.hasPrefix("_") })
                }.sorted()
            }
        }
        .releaseNoteKeyboard(model.editor)
        .interactiveDismissDisabled(model.busy || draft.changed)
    }

    private var identity: some View {
        Section {
            TextField(tr("sidebar.section.typeName"), text: $draft.name)
                .textInputAutocapitalization(.words)
                .autocorrectionDisabled()
                .accessibilityIdentifier("type.canonical")
            LabeledContent(tr("sidebar.section.name")) {
                TextField(tr("sidebar.section.name"), text: $draft.label,
                          prompt: Text(TypeCollection.plural(draft.normalized)))
                    .multilineTextAlignment(.trailing)
                    .autocorrectionDisabled()
                    .accessibilityIdentifier("type.label")
            }
            Toggle(tr("sidebar.section.showInSidebar"), isOn: $draft.visible)
                .accessibilityIdentifier("type.visible")
        } header: {
            Text(tr("sidebar.section.typeName"))
        } footer: {
            if let error {
                Text(tr(error)).foregroundStyle(.red)
            } else if draft.renaming {
                Label(draft.filename, phosphor: "file-text")
            }
        }
    }

    private var appearance: some View {
        Section {
            NavigationLink {
                IconPicker(draft: appearanceBinding)
            } label: {
                HStack {
                    SavedViewIcon(draft: appearanceBinding.wrappedValue)
                    Text(tr("sidebar.action.customizeIconColor"))
                }
            }
            LabeledContent(tr("customize.color")) {
                TextField(tr("customize.color"), text: $draft.color)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .multilineTextAlignment(.trailing)
                    .accessibilityIdentifier("type.color")
            }
        }
    }

    private var appearanceBinding: Binding<ViewDraft> {
        Binding(get: { ViewDraft(icon: draft.icon, color: draft.color) }, set: {
            draft.icon = $0.icon
            draft.color = $0.color
        })
    }

    private var defaults: some View {
        Section {
            NavigationLink {
                ViewSorting(sort: $draft.sort, fields: displayChoices)
            } label: {
                let item = ViewSort(draft.sort)
                rowLabel(sortTitle(item), icon: item.descending ? "sort-descending" : "sort-ascending")
            }
            .accessibilityIdentifier("type.sort")
            NavigationLink {
                DisplayFields(selection: $draft.display, fields: displayChoices)
            } label: {
                LabeledContent {
                    Text(draft.display.count, format: .number)
                } label: {
                    rowLabel(tr("noteList.properties.showInNoteList"), icon: "list-dashes")
                }
            }
            .accessibilityIdentifier("type.display")
            NavigationLink {
                TemplateEditor(template: $draft.template)
            } label: {
                Label {
                    VStack(alignment: .leading, spacing: 5) {
                        Text(tr("customize.template"))
                        if !draft.template.isEmpty {
                            Text(verbatim: draft.template)
                                .font(.system(.caption, design: .monospaced))
                                .foregroundStyle(.secondary)
                                .lineLimit(2)
                        }
                    }
                } icon: {
                    PhosphorMark("file-text").foregroundStyle(.tint)
                }
                .labelStyle(InspectorLabelStyle())
            }
            .accessibilityIdentifier("type.template")
        }
    }

    private func sortTitle(_ item: ViewSort) -> String {
        let custom = item.field.hasPrefix("property:") ? String(item.field.dropFirst(9)) : item.field
        let label = ViewSort.builtIns.contains(item.field) ? tr("noteList.sort." + item.field) : custom
        return tr("noteList.sort.by").replacingOccurrences(of: "{label}", with: label)
    }

    private var displayChoices: [String] {
        let builtin = ["type", "title", "status", "tags", "favorite", "filename"]
        let custom = Set(suggestions + draft.display + draft.fields.map(\.key))
        return builtin + custom.subtracting(builtin).sorted()
    }

    @ViewBuilder private var schema: some View {
        Section(tr("inspector.title.properties")) {
            fields(.property)
            addField(TypeField(key: "", value: ""), title: tr("inspector.properties.addProperty"))
                .accessibilityIdentifier("type.property.add")
        }
        Section {
            fields(.relationship)
            addField(TypeField(key: "", links: []), title: tr("mobile.properties.addRelationships"))
                .accessibilityIdentifier("type.relationship.add")
        }
    }

    private func rowLabel(_ title: String, icon: String) -> some View {
        Label { Text(verbatim: title) } icon: { PhosphorMark(icon).foregroundStyle(.tint) }
            .labelStyle(InspectorLabelStyle())
    }

    private func addField(_ field: TypeField, title: String) -> some View {
        Button {
            activeField = TypeFieldRequest(field: field)
        } label: {
            rowLabel(title, icon: "plus")
        }
    }

    private func fields(_ kind: TypeField.Kind) -> some View {
        ForEach(draft.fields.filter { $0.kind == kind }) { field in
            Button {
                activeField = TypeFieldRequest(field: field, previous: field.key)
            } label: {
                LabeledContent {
                    let display = field.links.compactMap(InspectorLink.init).map(\.display)
                    Text(display.isEmpty ? field.value : display.joined(separator: ", ")).lineLimit(2)
                } label: {
                    rowLabel(field.key, icon: kind == .property ? "text-align-left" : "link")
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("type.field." + field.key)
            .swipeActions(allowsFullSwipe: false) {
                Button(tr("common.remove"), phosphor: "trash", role: .destructive) {
                    draft.fields.removeAll { $0.id == field.id }
                }
            }
        }
    }

    @ToolbarContentBuilder private var actions: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button(tr("common.cancel")) { dismiss() }.keyboardShortcut(.cancelAction).disabled(model.busy)
        }
        ToolbarItem(placement: .confirmationAction) {
            Button(tr("common.save")) { model.saveType(draft) { dismiss() } }
                .disabled(error != nil || model.busy || model.syncing || (!draft.changed && draft.original != nil))
                .accessibilityIdentifier("type.save")
        }
    }
}

private struct TemplateEditor: View {
    @Binding var template: String
    @FocusState private var editing: Bool

    var body: some View {
        ZStack(alignment: .topLeading) {
            TextEditor(text: $template)
                .font(.system(.body, design: .monospaced))
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .focused($editing)
                .accessibilityIdentifier("type.template.text")
            if template.isEmpty {
                Text(tr("customize.templatePlaceholder"))
                    .foregroundStyle(.tertiary)
                    .padding(.horizontal, 5)
                    .padding(.vertical, 8)
                    .allowsHitTesting(false)
            }
        }
        .padding(.horizontal)
        .navigationTitle(tr("customize.template"))
        .task { editing = true }
    }
}
