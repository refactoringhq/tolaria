import SwiftUI

struct NoteInspector: View {
    @Environment(Workspace.self) private var model
    @Environment(\.layoutDirection) private var direction
    let editor: EditorSession
    var inSplitView = false
    @State private var inspectorWidth: CGFloat = 0
    @State private var destination: InspectorPage?
    @State private var error = false
    @State private var creatingType: TypeDraft?

    private enum InspectorPage: Hashable {
        case property(InspectorField?)
        case placeholder(String)
        case relationship(String)
    }

    var body: some View {
        let note = editor.note
        let snapshot = InspectorSnapshot(note: note, displayModes: model.listPreferences.displayModes)
        let schema = InspectorSchema(note: note, catalog: model.typeCatalog)
        NavigationStack {
            Form {
                overview(note)
                if model.failed == "mobile.settings.saveFailed" {
                    Text(tr("mobile.settings.saveFailed")).foregroundStyle(.red)
                }
                if note.invalidFrontmatter {
                    invalidProperties
                } else {
                    setupActions(schema)
                    properties(snapshot)
                    suggestionsAndLinks(schema, snapshot)
                }
                InspectorReferences(editor: editor)
                info(note)
            }
            .motionProbe(.inspector)
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { inspectorWidth = $0 }
            .simultaneousGesture(inSplitView ? dismissInspector : nil)
            .disabled(editor.suspended)
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle(tr("inspector.title.properties"))
            .navigationBarTitleDisplayMode(.inline)
            .navigationDestination(item: $destination) { page in
                switch page {
                case .property(let field):
                    InspectorPropertyForm(editor: editor, field: field)
                case .placeholder(let key):
                    InspectorPropertyForm(editor: editor, field: nil, suggestedKey: key,
                                          suggestedKind: model.listPreferences.suggestedKind(for: key))
                case .relationship(let key):
                    InspectorRelationshipForm(editor: editor, initialKey: key)
                }
            }
            .defersVaultChange(while: creatingType != nil || destination != nil)
            .sheet(item: $creatingType) { TypeEditor(draft: $0) }
            .toolbar {
                if !note.invalidFrontmatter {
                    ToolbarItem(placement: .topBarLeading) {
                        Button(tr("inspector.properties.addProperty"), systemImage: "plus") {
                            destination = .property(nil)
                        }
                        .accessibilityIdentifier("inspector.add")
                        .disabled(model.syncing)
                    }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button(tr("common.done")) { editor.inspector = false }
                        .accessibilityIdentifier("inspector.close")
                        .keyboardShortcut(.cancelAction)
                }
            }
            .alert(tr("inspector.empty.invalidProperties"), isPresented: $error) {
                Button(tr("common.done"), role: .cancel) {}
            }
        }
        .releaseNoteKeyboard(editor, when: editor.inspector)
    }

    private var dismissInspector: some Gesture {
        DragGesture(minimumDistance: 20).onEnded { value in
            guard destination == nil, creatingType == nil else { return }
            let gesture = PanelGesture(start: value.startLocation.x, width: inspectorWidth,
                                       rtl: direction == .rightToLeft)
            if gesture.closesInspector(horizontal: value.translation.width, vertical: value.translation.height) {
                editor.inspector = false
            }
        }
    }

    @ViewBuilder private func suggestionsAndLinks(
        _ schema: InspectorSchema, _ snapshot: InspectorSnapshot
    ) -> some View {
        let phone = UIDevice.current.userInterfaceIdiom == .phone
        if !phone { placeholders(schema) }
        relationships(snapshot)
        if phone { placeholders(schema) }
        Section {
            Button(tr("mobile.properties.addRelationships"), systemImage: "link") {
                destination = .relationship("")
            }
            .accessibilityIdentifier("inspector.relationship")
        }
    }

    @ViewBuilder private func setupActions(_ schema: InspectorSchema) -> some View {
        if schema.canInitialize {
            Button(tr("inspector.empty.initializeProperties"), systemImage: "list.bullet.rectangle") {
                change("type", to: editor.note.type)
            }
            .disabled(!model.canEditAppearance(editor))
            .accessibilityIdentifier("inspector.initialize")
        } else if let missing = schema.missingType {
            Button(tr("inspector.properties.missingType"), systemImage: "exclamationmark.triangle") {
                creatingType = TypeDraft(name: missing)
            }
            .accessibilityLabel(tr("inspector.properties.missingTypeAria").replacingOccurrences(
                of: "{type}", with: missing
            ))
            .accessibilityIdentifier("missing-type-warning")
            .disabled(model.busy || model.syncing)
        }
    }

    @ViewBuilder private func placeholders(_ schema: InspectorSchema) -> some View {
        if !schema.properties.isEmpty {
            Section {
                ForEach(schema.properties) { field in
                    InspectorSuggestionRow(field: field) { destination = .placeholder(field.key) }
                }
            }
            .disabled(!model.canEditAppearance(editor))
        }
        if !schema.relationships.isEmpty {
            Section {
                ForEach(schema.relationships) { field in
                    InspectorSuggestionRow(field: field) { destination = .relationship(field.key) }
                }
            }
            .disabled(!model.canEditAppearance(editor))
        }
    }

    private func overview(_ note: Note) -> some View {
        Section {
            HStack(spacing: 12) {
                TypeBadge(name: note.type)
                VStack(alignment: .leading, spacing: 3) {
                    Text(note.title).font(.headline).lineLimit(3)
                    Text(note.path).font(.footnote).foregroundStyle(.secondary).lineLimit(2)
                }
            }
            .accessibilityElement(children: .combine)
            if !note.invalidFrontmatter {
                NoteIconRow(editor: editor)
                let binding = Binding(get: { note.type }, set: selectType)
                Picker(tr("sidebar.section.typeName"), selection: binding) {
                    ForEach(Set(model.library.types + [note.type]).sorted(), id: \.self) { type in
                        Text(type).tag(type)
                    }
                }
            }
        }
    }

    private var invalidProperties: some View {
        Section {
            Label(tr("inspector.empty.invalidProperties"), systemImage: "exclamationmark.triangle")
            Button(tr("inspector.empty.fixInEditor")) {
                if !editor.raw { editor.toggleSource() }
                editor.inspector = false
                editor.focused = true
            }
        }
    }

    private func properties(_ snapshot: InspectorSnapshot) -> some View {
        Section {
            ForEach(snapshot.fields) { field in
                InspectorPropertyRow(field: field) {
                    destination = .property(field)
                } apply: { value in
                    change(field.key, to: value, kind: .boolean)
                }
                .contextMenu { InspectorDisplayMenu(editor: editor, field: field) }
            }
        }
    }
}

extension NoteInspector {
    @ViewBuilder private func relationships(_ snapshot: InspectorSnapshot) -> some View {
        let links = model.referenceLinks
        ForEach(snapshot.relationships) { group in
            Section {
                ForEach(group.links.indices, id: \.self) { index in
                    HStack {
                        InspectorTarget(editor: editor, link: group.links[index], links: links,
                                        relationship: (group, index))
                            .accessibilityActions {
                                neighborhood(group.links[index], links: links)
                                removeButton(index, from: group)
                            }
                        Spacer(minLength: 4)
                        removalControl(index, from: group)
                    }
                    .buttonStyle(.borderless)
                    .swipeActions(allowsFullSwipe: false) { removeButton(index, from: group) }
                    .contextMenu {
                        neighborhood(group.links[index], links: links)
                        removeButton(index, from: group)
                    }
                }
                Button(tr("inspector.relationship.add"), systemImage: "plus") {
                    destination = .relationship(group.key)
                }
            } header: {
                Text(InspectorSuggestionRow.title(group.key)).textCase(nil)
            }
        }
    }

    private func info(_ note: Note) -> some View {
        Section(tr("inspector.info.title")) {
            if let vault = model.active {
                LabeledContent(tr("inspector.properties.workspace"), value: vault.label)
            }
            LabeledContent(tr("inspector.info.created")) {
                if let created = note.created {
                    Text(created, format: .dateTime.month().day().year().hour().minute())
                } else {
                    Text(verbatim: "–")
                }
            }
            .accessibilityIdentifier("property-row-created")
            LabeledContent(tr("inspector.info.modified")) {
                Text(note.modified, format: .dateTime.month().day().year().hour().minute())
            }
            let words = note.body.split(whereSeparator: \.isWhitespace).count
            LabeledContent(tr("inspector.info.words"), value: words, format: .number)
            LabeledContent(tr("inspector.info.size")) {
                Text(Int64(note.source.utf8.count), format: .byteCount(style: .file))
            }
        }
    }

    @ViewBuilder private func neighborhood(_ link: InspectorLink, links: NeighborhoodLinks) -> some View {
        let matches = links.candidates(link.target)
        if matches.count == 1, let note = matches.first {
            Button(tr("editor.toolbar.openNeighborhood"), systemImage: "point.3.connected.trianglepath.dotted") {
                guard model.editor === editor, !model.busy,
                      model.referenceLinks.candidates(link.target).map(\.path) == [note.path] else { return }
                editor.inspector = false
                model.showNeighborhood(note.path, split: inSplitView)
            }
            .disabled(model.busy)
        }
    }

    private func removalControl(_ index: Int, from group: InspectorRelationship) -> some View {
        Button(role: .destructive) {
            remove(index, from: group)
        } label: {
            Image(systemName: "minus.circle")
                .frame(minWidth: 44, minHeight: 44)
                .contentShape(Rectangle())
        }
        .disabled(!model.canEditAppearance(editor))
        .accessibilityLabel(tr("common.remove"))
        .accessibilityValue(group.links[index].display)
        .accessibilityIdentifier("inspector.relationship.remove")
    }

    private func removeButton(_ index: Int, from group: InspectorRelationship) -> some View {
        Button(tr("common.remove"), systemImage: "minus.circle", role: .destructive) {
            remove(index, from: group)
        }
    }

    private func remove(_ index: Int, from group: InspectorRelationship) {
        guard model.canEditAppearance(editor) else { error = true; return }
        model.execute {
            guard model.editor === editor else { throw WorkspaceFileError.externalChange }
            return try .removeRelationship(from: editor.currentNote(), group: group, index: index)
        }
    }

    private func selectType(_ name: String) {
        guard model.canEditAppearance(editor) else { error = true; return }
        let baseline = InspectorBaseline(editor.note.source)
        model.execute {
            guard model.editor === editor, baseline.matches(editor.source) else {
                throw WorkspaceFileError.externalChange
            }
            return try .updatePrimaryType(editor.currentNote(), to: name)
        }
    }

    private func change(_ key: String, to value: String?, kind: InspectorKind? = nil) {
        guard model.canEditAppearance(editor) else { error = true; return }
        do { try editor.change(key, to: value, kind: kind) } catch { self.error = true }
    }
}

private struct InspectorPropertyRow: View {
    let field: InspectorField
    let edit: () -> Void
    let apply: (String) -> Void

    var body: some View {
        HStack(spacing: 12) {
            Button(action: edit) {
                LabeledContent {
                    if field.switchValue == nil { InspectorDisplayValue(field: field) }
                } label: {
                    Label(field.displayName, systemImage: field.kind.icon)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("inspector.edit." + field.key)
            if let checked = field.switchValue {
                let state = Binding(get: { checked }, set: { apply(String($0)) })
                Toggle(field.displayName, isOn: state).labelsHidden()
            } else if field.kind == .url, let url = InspectorKind.webURL(field.text) {
                Link(destination: url) {
                    Label(tr("mobile.status.open"), systemImage: "arrow.up.right.square")
                        .labelStyle(.iconOnly)
                }
                .buttonStyle(.borderless)
            } else {
                Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.tertiary)
                    .accessibilityHidden(true)
            }
        }
    }
}

extension InspectorField {
    var displayName: String {
        switch NoteHeader.canonical(key) {
        case "status": InspectorKind.status.label
        case "tags": InspectorKind.list.label
        case "title": tr("inspector.relationship.noteTitle")
        default: key
        }
    }
}

extension InspectorKind {
    var label: String { tr("inspector.properties.valueKind." + rawValue) }

    var icon: String {
        switch self {
        case .text: "text.alignleft"
        case .number: "number"
        case .date: "calendar"
        case .boolean: "switch.2"
        case .status: "circle.dotted"
        case .url: "link"
        case .list: "tag"
        case .color: "paintpalette"
        }
    }
}
