import SwiftUI

struct NoteInspector: View {
    @Environment(Workspace.self) private var model
    @Environment(\.layoutDirection) private var direction
    let editor: EditorSession
    var inSplitView = false
    var detent: Binding<PresentationDetent>?
    var sheetNavigation: InspectorNavigation?
    @State private var columnNavigation = InspectorNavigation()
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
        let schema = InspectorSchema(note: note, catalog: model.typeCatalog, snapshot: snapshot)
        NavigationStack {
            NeighborhoodReader(path: note.path, scope: .inspector) { result in
                Form {
                    overview(schema, snapshot)
                    preferenceNotice
                    if note.invalidFrontmatter {
                        invalidProperties
                    } else {
                        setupActions(schema)
                            .listRowInsets(InspectorLabelStyle.insets)
                        properties(schema, snapshot)
                        relationships(schema, snapshot)
                        addRelationship
                    }
                    InspectorReferences(result: result) { follow($0, action: .linked) }
                    InspectorInfo(editor: editor)
                }
            }
            .font(inSplitView ? .subheadline : .callout)
            .environment(\.defaultMinListRowHeight, inSplitView ? 46 : 47)
            .contentMargins(.top, 12, for: .scrollContent)
            .listSectionSpacing(inSplitView ? 12 : 14)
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
            .alert(tr("status.sync.error"), isPresented: workspaceFailure) {
                model.errorButtons
            } message: { Text(tr(model.failed ?? "")) }
            .sheet(item: $creatingType) { TypeEditor(draft: $0).workspaceSheet() }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button { editor.inspector = false } label: {
                        PhosphorMark("x").toolbarHitArea()
                    }
                    .accessibilityLabel(tr("window.close"))
                    .accessibilityIdentifier("inspector.close")
                    .keyboardShortcut(.cancelAction)
                }
                ToolbarItem(placement: .topBarTrailing) {
                    if let detent {
                        InspectorResizeButton(detent: detent)
                    } else if !note.invalidFrontmatter {
                        addProperty(toolbar: true)
                    }
                }
            }
            .alert(tr("inspector.empty.invalidProperties"), isPresented: $error) {
                Button(tr("common.done"), role: .cancel) {}
            }
        }
        // The overview disappears while a pushed property or filename draft is still open.
        .defersVaultChange(while: creatingType != nil || destination != nil, owner: editor.id)
        .defersVaultChange(while: expanded != nil)
        .releaseNoteKeyboard(editor, when: editor.inspector)
        .onDisappear {
            if inSplitView { columnNavigation.finish(in: model, editor: editor, split: true) }
        }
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

    private func addProperty(toolbar: Bool = false) -> some View {
        Button { destination = .property(nil) } label: {
            if toolbar {
                PhosphorMark("plus").toolbarHitArea()
            } else {
                InspectorActionLabel(title: tr("inspector.properties.addProperty"), icon: "plus")
            }
        }
        .accessibilityLabel(tr("inspector.properties.addProperty"))
        .accessibilityIdentifier(!toolbar && inSplitView ? "inspector.add.inline" : "inspector.add")
        .disabled(model.syncing)
    }

    private var addRelationship: some View {
        Section {
            Button {
                destination = .relationship("")
            } label: {
                InspectorActionLabel(title: tr("mobile.properties.addRelationship"), icon: "plus")
            }
            .listRowInsets(InspectorLabelStyle.insets)
            .accessibilityIdentifier("inspector.relationship")
            .disabled(!model.canEditAppearance(editor))
        }
    }

    @ViewBuilder private func setupActions(_ schema: InspectorSchema) -> some View {
        if schema.canInitialize {
            Button {
                change("type", to: editor.note.type)
            } label: {
                InspectorActionLabel(title: tr("inspector.empty.initializeProperties"), icon: "list-bullets")
            }
            .disabled(!model.canEditAppearance(editor))
            .accessibilityIdentifier("inspector.initialize")
        } else if let missing = schema.missingType {
            Button {
                creatingType = TypeDraft(name: missing)
            } label: {
                InspectorActionLabel(title: tr("inspector.properties.missingType"), icon: "warning")
            }
            .accessibilityLabel(tr("inspector.properties.missingTypeAria").replacingOccurrences(
                of: "{type}", with: missing
            ))
            .accessibilityIdentifier("missing-type-warning")
            .disabled(model.busy || model.syncing)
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

    private func properties(_ schema: InspectorSchema, _ snapshot: InspectorSnapshot) -> some View {
        Section {
            InspectorFilenameRow(path: editor.note.path) {
                guard editor.finishComposition() else { return }
                expanded = nil
                destination = .filename(editor.note.path, editor.currentNote().title)
            }
            headingAction
            ForEach(schema.propertyRows(in: snapshot)) { row in
                if let field = row.value {
                    property(field)
                } else {
                    InspectorSuggestionRow(key: row.key) { destination = .placeholder(row.key) }
                }
            }
            addProperty()
        }
        .listRowInsets(InspectorLabelStyle.insets)
        .disabled(!model.canEditAppearance(editor))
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

private extension NoteInspector {
    @ViewBuilder var headingAction: some View {
        let note = editor.note
        let first = note.body.drop(while: \.isWhitespace).prefix { !$0.isNewline }
        let filename = (note.path as NSString).lastPathComponent.stem
        if first.hasPrefix("# "), let heading = NotePreview(String(first)).heading,
           filename.caseInsensitiveCompare(CreationPaths.slug(heading)) != .orderedSame {
            Button {
                guard model.canEditAppearance(editor), editor.note.path == note.path else { return }
                model.renameToTitle(note)
            } label: {
                Text(tr("mobile.properties.useHeading"))
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(Color.inspectorAction)
                    .padding(.leading, 29)
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .accessibilityIdentifier("inspector.filename.useHeading")
        }
    }

    @ViewBuilder var preferenceNotice: some View {
        if model.vaultPreferencesUnavailable, let vault = model.active {
            Section { VaultPreferenceRecovery(vault: vault) }
        } else if model.failed == "mobile.settings.saveFailed" {
            Text(tr("mobile.settings.saveFailed")).foregroundStyle(.red)
        }
    }

    func follow(_ note: Note, action: InspectorNavigation.Action) {
        let navigation = sheetNavigation ?? columnNavigation
        guard editor.inspector, !model.busy,
              let source = navigation.source(in: model, editor: editor, split: inSplitView) else { return }
        navigation.request(action, path: note.path, from: source)
        editor.inspector = false
    }
}

extension NoteInspector {
    @ViewBuilder private func relationships(_ schema: InspectorSchema, _ snapshot: InspectorSnapshot) -> some View {
        ForEach(schema.relationshipRows(in: snapshot)) { row in
            let title = InspectorField.displayName(for: row.key)
            Section {
                if let group = row.value { linkedNotes(group) }
                Button {
                    destination = .relationship(row.key)
                } label: {
                    InspectorActionLabel(title: tr("inspector.relationship.add"), icon: "plus")
                }
                .listRowInsets(InspectorLabelStyle.insets)
                .accessibilityIdentifier((row.value == nil ? "inspector.suggest." : "inspector.relationship.add.")
                                         + row.key)
                .accessibilityHint(title)
                .disabled(!model.canEditAppearance(editor))
            } header: {
                Text(title).font(.footnote.weight(.semibold)).foregroundStyle(.secondary).textCase(nil)
            }
        }
    }

    private func linkedNotes(_ group: InspectorRelationship) -> some View {
        let links = model.referenceLinks
        return ForEach(group.links.indices, id: \.self) { index in
            HStack(spacing: 8) {
                InspectorTarget(editor: editor, link: group.links[index], links: links,
                                relationship: (group, index), follow: { follow($0, action: .linked) },
                                edit: { editRelationship(index, from: group) })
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
    }

    @ViewBuilder private func neighborhood(_ link: InspectorLink, links: NeighborhoodLinks) -> some View {
        let matches = links.candidates(link.target)
        if matches.count == 1, let note = matches.first {
            Button(tr("editor.toolbar.openNeighborhood"), phosphor: "graph") {
                guard model.editor === editor, !model.busy,
                      model.referenceLinks.candidates(link.target).map(\.path) == [note.path] else { return }
                follow(note, action: .neighborhood)
            }
            .disabled(model.busy)
        }
    }

    private func editButton(_ index: Int, from group: InspectorRelationship) -> some View {
        Button(tr("menu.edit"), phosphor: "pencil") {
            editRelationship(index, from: group)
        }
        .disabled(!model.canEditAppearance(editor))
    }

    private func editRelationship(_ index: Int, from group: InspectorRelationship) {
        model.state.telemetry.capture(.editor(.relationship))
        destination = .replace(group, index)
    }

    private func removeButton(_ index: Int, from group: InspectorRelationship) -> some View {
        Button(tr("common.remove"), phosphor: "minus-circle", role: .destructive) {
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
