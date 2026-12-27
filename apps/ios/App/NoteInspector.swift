import SwiftUI

struct NoteInspector: View {
    @Environment(Workspace.self) private var model
    @Environment(\.layoutDirection) private var direction
    let editor: EditorSession
    var inSplitView = false
    var detent: Binding<PresentationDetent>?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var expanded: OverviewField?
    @State private var inspectorWidth: CGFloat = 0
    @State private var destination: InspectorPage?
    @State private var error = false
    @State private var creatingType: TypeDraft?

    private enum InspectorPage: Hashable {
        case filename(String, String)
        case property(InspectorField?)
        case placeholder(String)
        case relationship(String)
        case replace(InspectorRelationship, Int)
    }

    var body: some View {
        let note = editor.note
        let snapshot = InspectorSnapshot(note: note, displayModes: model.listPreferences.displayModes)
        let schema = InspectorSchema(note: note, catalog: model.typeCatalog)
        NavigationStack {
            NeighborhoodReader(path: note.path) { result in
                Form {
                    overview(schema, snapshot)
                    if model.failed == "mobile.settings.saveFailed" {
                        Text(tr("mobile.settings.saveFailed")).foregroundStyle(.red)
                    }
                    if note.invalidFrontmatter {
                        invalidProperties
                    } else {
                        setupActions(schema)
                        properties(snapshot)
                        if inSplitView { placeholders(schema, beforeLinks: true) }
                        relationships(snapshot)
                    }
                    InspectorReferences(result: result)
                    if !note.invalidFrontmatter { additions(schema) }
                    info(note)
                }
            }
            .contentMargins(.top, 12, for: .scrollContent)
            .listSectionSpacing(14)
            .motionProbe(.inspector)
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { inspectorWidth = $0 }
            .simultaneousGesture(inSplitView ? dismissInspector : nil)
            .disabled(editor.suspended)
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle(tr("inspector.title.properties"))
            .navigationBarTitleDisplayMode(.inline)
            .navigationDestination(item: $destination) { page in
                switch page {
                case .filename(let path, let title):
                    FileActionPanel(action: .rename(path, folder: false), matchingTitle: title)
                        .navigationBarBackButtonHidden()
                case .property(let field):
                    InspectorPropertyForm(editor: editor, field: field)
                case .placeholder(let key):
                    InspectorPropertyForm(editor: editor, field: nil, suggestedKey: key,
                                          suggestedKind: model.listPreferences.suggestedKind(for: key))
                case .relationship(let key):
                    InspectorRelationshipForm(editor: editor, initialKey: key)
                case .replace(let group, let index):
                    InspectorRelationshipForm(editor: editor, initialKey: group.key, selection: (group, index))
                }
            }
            .defersVaultChange(while: creatingType != nil || destination != nil || expanded != nil)
            .alert(tr("status.sync.error"), isPresented: workspaceFailure) {
                model.errorButtons
            } message: { Text(tr(model.failed ?? "")) }
            .sheet(item: $creatingType) { TypeEditor(draft: $0).workspaceSheet() }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button { editor.inspector = false } label: { PhosphorMark("x") }
                        .accessibilityLabel(tr("window.close"))
                        .accessibilityIdentifier("inspector.close")
                        .keyboardShortcut(.cancelAction)
                }
                ToolbarItem(placement: .topBarTrailing) {
                    if let detent {
                        InspectorResizeButton(detent: detent)
                    } else if !note.invalidFrontmatter {
                        addProperty
                    }
                }
            }
            .alert(tr("inspector.empty.invalidProperties"), isPresented: $error) {
                Button(tr("common.done"), role: .cancel) {}
            }
        }
        .releaseNoteKeyboard(editor, when: editor.inspector)
    }

    // The compact sheet owns the alert. Presenting it underneath would dismiss Properties.
    private var workspaceFailure: Binding<Bool> {
        Binding(get: {
            !inSplitView && editor.inspector && model.workspaceFailureVisible
        }, set: { if !$0 { model.failed = nil } })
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

    private var addProperty: some View {
        Button { destination = .property(nil) } label: {
            if detent == nil {
                PhosphorMark("plus")
            } else {
                Label {
                    Text(tr("inspector.properties.addProperty"))
                } icon: { PhosphorMark("plus") }
                .labelStyle(InspectorLabelStyle())
            }
        }
        .accessibilityLabel(tr("inspector.properties.addProperty"))
        .accessibilityIdentifier("inspector.add")
        .disabled(model.syncing)
    }

    @ViewBuilder private func additions(_ schema: InspectorSchema) -> some View {
        if detent != nil { Section { addProperty.frame(minHeight: 46).listRowInsets(InspectorLabelStyle.insets) } }
        placeholders(schema, beforeLinks: false)
        Section {
            Button {
                destination = .relationship("")
            } label: {
                Label { Text(tr("mobile.properties.addRelationships")) } icon: { PhosphorMark("link") }
                    .labelStyle(InspectorLabelStyle())
                    .frame(minHeight: 46)
            }
            .listRowInsets(InspectorLabelStyle.insets)
            .accessibilityIdentifier("inspector.relationship")
        }
    }

    @ViewBuilder private func setupActions(_ schema: InspectorSchema) -> some View {
        if schema.canInitialize {
            Button {
                change("type", to: editor.note.type)
            } label: {
                Label { Text(tr("inspector.empty.initializeProperties")) } icon: { PhosphorMark("list-bullets") }
            }
            .disabled(!model.canEditAppearance(editor))
            .accessibilityIdentifier("inspector.initialize")
        } else if let missing = schema.missingType {
            Button {
                creatingType = TypeDraft(name: missing)
            } label: {
                Label { Text(tr("inspector.properties.missingType")) } icon: { PhosphorMark("warning") }
            }
            .accessibilityLabel(tr("inspector.properties.missingTypeAria").replacingOccurrences(
                of: "{type}", with: missing
            ))
            .accessibilityIdentifier("missing-type-warning")
            .disabled(model.busy || model.syncing)
        }
    }

    @ViewBuilder private func placeholders(_ schema: InspectorSchema, beforeLinks: Bool) -> some View {
        let include: (TypeField) -> Bool = { (inSplitView && schema.isTypeField($0)) == beforeLinks }
        let other = schema.properties.filter { include($0) && NoteHeader.canonical($0.key) != "status" }
        let links = schema.relationships.filter(include)
        if !other.isEmpty {
            Section {
                ForEach(other) { field in
                    InspectorSuggestionRow(field: field) { destination = .placeholder(field.key) }
                }
            }
            .disabled(!model.canEditAppearance(editor))
        }
        if !links.isEmpty {
            Section {
                ForEach(links) { field in
                    InspectorSuggestionRow(field: field) { destination = .relationship(field.key) }
                }
            }
            .disabled(!model.canEditAppearance(editor))
        }
    }

    private enum OverviewField { case type, status, folder }

    private func expansion(_ field: OverviewField) -> Binding<Bool> {
        Binding(get: { expanded == field }, set: { showing in
            withAnimation(reduceMotion ? nil : .snappy(duration: 0.26)) {
                expanded = showing ? field : nil
            }
        })
    }

    @ViewBuilder private func overview(_ schema: InspectorSchema, _ snapshot: InspectorSnapshot) -> some View {
        let note = editor.note
        if !note.invalidFrontmatter {
            Section {
                InspectorTypePicker(selection: Binding(get: { note.type }, set: selectType),
                                    expanded: expansion(.type))
                status(schema, snapshot)
                InspectorFolderRow(path: note.path, expanded: expansion(.folder))
                InspectorFilenameRow(path: note.path) {
                    guard editor.finishComposition() else { return }
                    expanded = nil
                    destination = .filename(note.path, editor.currentNote().title)
                }
            }
            .listRowInsets(InspectorLabelStyle.insets)
            .disabled(!model.canEditAppearance(editor))
        }
    }

    @ViewBuilder private func status(_ schema: InspectorSchema, _ snapshot: InspectorSnapshot) -> some View {
        if let field = snapshot.fields.first(where: { NoteHeader.canonical($0.key) == "status" }) {
            if field.kind == .status && editor.note.property(field.key)?.isList != true {
                statusPicker(field.key, field: field, page: .property(field))
            } else {
                property(field)
            }
        } else if let field = schema.properties.first(where: { NoteHeader.canonical($0.key) == "status" }) {
            statusPicker(field.key, field: nil, page: .placeholder(field.key))
        }
    }

    private func statusPicker(_ key: String, field: InspectorField?, page: InspectorPage) -> some View {
        InspectorStatusPicker(editor: editor, key: key, field: field, expanded: expansion(.status),
                              edit: { destination = page }, select: { change(key, to: $0, kind: .status) })
    }

    private var invalidProperties: some View {
        Section {
            Label { Text(tr("inspector.empty.invalidProperties")) } icon: { PhosphorMark("warning") }
            Button(tr("inspector.empty.fixInEditor")) {
                if !editor.raw { editor.toggleSource() }
                editor.inspector = false
                editor.focused = true
            }
        }
    }

    private func properties(_ snapshot: InspectorSnapshot) -> some View {
        let other = snapshot.fields.filter { NoteHeader.canonical($0.key) != "status" }
        return Section {
            ForEach(other) { field in property(field) }
        }
    }

    private func property(_ field: InspectorField) -> some View {
        InspectorPropertyRow(field: field) {
            destination = .property(field)
        } apply: { value in
            change(field.key, to: value, kind: .boolean)
        }
        .listRowInsets(InspectorLabelStyle.insets)
        .contextMenu { InspectorDisplayMenu(editor: editor, field: field) }
    }
}

extension NoteInspector {
    @ViewBuilder private func relationships(_ snapshot: InspectorSnapshot) -> some View {
        let links = model.referenceLinks
        ForEach(snapshot.relationships) { group in
            Section {
                ForEach(group.links.indices, id: \.self) { index in
                    HStack(spacing: 8) {
                        InspectorTarget(editor: editor, link: group.links[index], links: links,
                                        relationship: (group, index)) { editRelationship(index, from: group) }
                            .accessibilityActions {
                                neighborhood(group.links[index], links: links)
                                editButton(index, from: group)
                            }
                        InspectorUnlinkButton(name: group.links[index].display) { remove(index, from: group) }
                            .disabled(!model.canEditAppearance(editor))
                    }
                    .buttonStyle(.borderless)
                    .frame(minHeight: 46)
                    .listRowInsets(InspectorLabelStyle.insets)
                    .swipeActions(allowsFullSwipe: false) { removeButton(index, from: group) }
                    .contextMenu {
                        editButton(index, from: group)
                        neighborhood(group.links[index], links: links)
                        removeButton(index, from: group)
                    }
                }
                Button {
                    destination = .relationship(group.key)
                } label: {
                    Label {
                        Text(tr("inspector.relationship.add"))
                    } icon: { PhosphorMark("plus") }
                    .labelStyle(InspectorLabelStyle())
                    .frame(maxWidth: .infinity, minHeight: 46, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .listRowInsets(InspectorLabelStyle.insets)
            } header: {
                Text(InspectorSuggestionRow.title(group.key)).font(.subheadline.weight(.semibold)).textCase(nil)
            }
        }
    }

    private func info(_ note: Note) -> some View {
        Section(tr("inspector.info.title")) {
            VStack(alignment: .leading, spacing: 3) {
                Text(note.title).font(.headline).lineLimit(3)
                Text(note.path).font(.footnote).foregroundStyle(.secondary).lineLimit(2)
            }
            .accessibilityElement(children: .combine)
            if !note.invalidFrontmatter { NoteIconRow(editor: editor) }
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

    private func editButton(_ index: Int, from group: InspectorRelationship) -> some View {
        Button(tr("menu.edit"), systemImage: "pencil") {
            editRelationship(index, from: group)
        }
        .disabled(!model.canEditAppearance(editor))
    }

    private func editRelationship(_ index: Int, from group: InspectorRelationship) {
        model.state.telemetry.capture(.editor(.relationship))
        destination = .replace(group, index)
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
