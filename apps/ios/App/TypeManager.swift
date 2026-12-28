import SwiftUI

extension Workspace {
    var typeCatalog: TypeCollection { typeCatalog(in: library) }

    func typeCatalog(in library: Library) -> TypeCollection {
        TypeCollection(names: library.types, definitions: Array(definitions.values))
    }

    var selectedType: TypeSection? {
        guard case .type(let name) = scope else { return nil }
        return typeCatalog[name]
    }

    func displayedFields(for note: Note) -> [String] {
        if let currentView, !currentView.draft.display.isEmpty { return currentView.draft.display }
        let fields = listPreferences.fields(for: scope)
        if !fields.isEmpty { return fields }
        return definitions[note.type.folded]?.listPropertiesDisplay ?? []
    }

    func followType(_ previous: TypeSection?, change: VaultChange) {
        guard let definition = previous?.definition else { return }
        let prior = definition.note.path
        if let note = library[change.moved[prior] ?? prior], let renamed = TypeDefinition(note) {
            scope = .type(renamed.name)
        } else if change.deleted.contains(prior), typeCatalog[definition.name] == nil {
            scope = .all
        }
    }

    func saveType(_ draft: TypeDraft, completion: @escaping @MainActor () -> Void = {}) {
        guard !busy, !syncing else { return }
        execute({ [self] in
            .editType(try TypeMutation.save(draft, in: library.notes, now: Date()))
        }, completion: { [self] in
            if draft.original == nil && draft.renaming {
                history.relabel([.type(draft.initialName): .type(draft.normalized)])
            }
            if scope == .type(draft.initialName) && draft.renaming {
                scope = .type(draft.normalized)
                history.visit(Location(scope: scope, path: selected?.path, archived: showArchived))
            }
            completion()
        })
    }

    func moveType(_ section: TypeSection, offset: Int, in visible: [TypeSection], vault: String?) {
        guard let vault, !busy, !syncing else { return }
        execute { [self] in
            guard active?.id == vault else { throw WorkspaceFileError.externalChange }
            try TypeMutation.verifyOrder(visible, current: typeCatalog.visible)
            return .editType(try TypeMutation.move(section.name, offset: offset,
                                                   sections: visible, notes: library.notes))
        }
    }

    func toggleType(_ section: TypeSection) {
        var draft = section.draft
        draft.visible.toggle()
        saveType(draft)
    }
}

struct TypeSectionList: View {
    @Environment(Workspace.self) private var model
    @State private var expanded = true
    @Binding var editing: TypeDraft?
    let customize: () -> Void
    @State private var deletion: TypeDeletion?

    var body: some View {
        let library = model.displayedLibrary
        let collection = model.typeCatalog(in: library)
        let entries = collection.visible
        let counts = expanded ? collection.counts(in: library.notes, pending: model.pendingRows) : [:]
        Section {
            if expanded {
                ForEach(entries) { section in
                    row(section, in: entries, count: counts[section.name] ?? 0)
                }
                if entries.isEmpty {
                    Button(tr("sidebar.action.createType"), phosphor: "plus-circle") { model.presented = .newType }
                }
            }
        } header: {
            SidebarCreationHeader(content: .types, expanded: $expanded,
                                  customize: customize, create: { model.presented = .newType })
        }
        .defersVaultChange(while: deletion != nil)
        .confirmationDialog(tr("sidebar.action.deleteType"), isPresented: confirming, presenting: deletion) { target in
            Button(tr("sidebar.action.deleteType"), role: .destructive) {
                model.execute { try target.operation(in: model.active?.id, library: model.library) }
            }
        } message: { target in Text(target.definition.name) }
    }

    private var confirming: Binding<Bool> {
        Binding(get: { deletion != nil }, set: { if !$0 { deletion = nil } })
    }

    private func row(_ section: TypeSection, in visible: [TypeSection], count: Int) -> some View {
        let scope = CollectionScope.type(section.name)
        return Button {
            model.show(scope)
        } label: {
            HStack {
                TypeBadge(name: section.name).accessibilityHidden(true)
                Text(section.label).lineLimit(2)
                Spacer(minLength: 4)
                Text(count, format: .number).font(.subheadline.monospacedDigit())
                    .foregroundStyle(.secondary)
                Image(phosphor: "caret-right").font(.caption.bold()).foregroundStyle(.tertiary)
            }
            .contentShape(Rectangle())
        }
        .accessibilityIdentifier("sidebar." + section.name)
        .accessibilityAddTraits(model.scope == scope ? .isSelected : [])
        .contextMenu { actions(section, in: visible) }
        .accessibilityActions { actions(section, in: visible) }
        .swipeActions(allowsFullSwipe: false) {
            edit(section).tint(.indigo)
        }
    }

    @ViewBuilder private func actions(_ section: TypeSection, in visible: [TypeSection]) -> some View {
        let vault = model.active?.id
        Group {
            edit(section)
            Button(tr("command.note.newTypedNote").replacingOccurrences(of: "{type}", with: section.name),
                   phosphor: "note-pencil") {
                model.create(type: section.name)
            }
            Button(tr("sidebar.action.moveSectionUp"), phosphor: "arrow-up") {
                model.moveType(section, offset: -1, in: visible, vault: vault)
            }
            .disabled(visible.first?.id == section.id)
            Button(tr("sidebar.action.moveSectionDown"), phosphor: "arrow-down") {
                model.moveType(section, offset: 1, in: visible, vault: vault)
            }
            .disabled(visible.last?.id == section.id)
            hide(section)
            if let definition = section.definition {
                Divider()
                Button(definition.note.path, phosphor: "file-text") { model.open(definition.note) }
                Button(tr("sidebar.action.deleteType"), phosphor: "trash", role: .destructive) {
                    if let vault { deletion = TypeDeletion(definition: definition, vault: vault) }
                }
            }
        }
        .disabled(model.busy || model.syncing)
    }

    private func edit(_ section: TypeSection) -> some View {
        Button(tr("menu.edit"), phosphor: "pencil") { editing = section.draft }
            .accessibilityIdentifier("type.edit." + section.name)
    }

    private func hide(_ section: TypeSection) -> some View {
        Toggle(tr("sidebar.section.showInSidebar"), isOn: Binding(
            get: { section.visible },
            set: { _ in model.toggleType(section) }
        ))
    }
}

struct TypeCollectionTitle: View {
    let section: TypeSection
    let edit: () -> Void

    var body: some View {
        Button(action: edit) {
            HStack(spacing: 5) {
                TypeBadge(name: section.name).accessibilityHidden(true)
                Text(section.label).lineLimit(1).font(.headline)
                Image(phosphor: "sliders-horizontal").imageScale(.small).foregroundStyle(.secondary)
            }
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .tint(.primary)
        .accessibilityHint(tr("menu.edit"))
        .accessibilityIdentifier("type.title")
    }
}

struct TypeVisibility: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @State private var editing: TypeDraft?

    private var matches: [TypeSection] {
        model.typeCatalog.all.filter {
            query.isEmpty || $0.label.localizedCaseInsensitiveContains(query) ||
                $0.name.localizedCaseInsensitiveContains(query)
        }
    }

    var body: some View {
        NavigationStack {
            List {
                Section(tr("sidebar.section.showInSidebar")) {
                    ForEach(matches) { section in
                        HStack(spacing: 12) {
                            Button { editing = section.draft } label: {
                                Label(section.label, phosphor: "pencil")
                                    .labelStyle(.iconOnly).frame(minWidth: 44, minHeight: 44)
                            }
                            .buttonStyle(.borderless)
                            Toggle(isOn: Binding(get: { section.visible }, set: { _ in model.toggleType(section) })) {
                                VStack(alignment: .leading) {
                                    Text(section.label)
                                    if section.name != section.label {
                                        Text(section.name).font(.caption).foregroundStyle(.secondary)
                                    }
                                }
                            }
                            .accessibilityIdentifier("type.visible." + section.name)
                        }
                    }
                }
            }
            .searchable(text: $query)
            .disabled(model.busy || model.syncing)
            .navigationTitle(tr("sidebar.group.types"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(tr("common.done")) { dismiss() }
                }
            }
            .sheet(item: $editing) { TypeEditor(draft: $0) }
        }
    }
}
