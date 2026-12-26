import SwiftUI

extension Workspace {
    var typeCatalog: TypeCollection {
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

    func moveType(_ section: TypeSection, offset: Int) {
        execute { [self] in
            .editType(try TypeMutation.move(section.name, offset: offset,
                                            sections: typeCatalog.visible, notes: library.notes))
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
    @State private var visibility = false
    @State private var editing: TypeDraft?
    @State private var deletion: TypeSection?

    var body: some View {
        let collection = model.typeCatalog
        let entries = collection.visible
        let counts = collection.counts(in: model.library.notes)
        Section {
            if expanded {
                ForEach(entries) { section in
                    row(section, in: entries, count: counts[section.name] ?? 0)
                }
                if entries.isEmpty {
                    Button(tr("sidebar.action.createType"), systemImage: "plus.circle") { model.presented = .newType }
                }
            }
        } header: {
            header
        }
        .sheet(item: $editing) { TypeEditor(draft: $0) }
        .defersVaultChange(while: editing != nil || deletion != nil || visibility)
        .sheet(isPresented: $visibility) { TypeVisibility() }
        .confirmationDialog(tr("sidebar.action.deleteType"), isPresented: confirming, presenting: deletion) { section in
            Button(tr("sidebar.action.deleteType"), role: .destructive) {
                if let definition = section.definition {
                    model.execute { .delete(path: definition.note.path) }
                }
            }
        } message: { section in Text(section.name) }
    }

    private var confirming: Binding<Bool> {
        Binding(get: { deletion != nil }, set: { if !$0 { deletion = nil } })
    }

    private var header: some View {
        HStack(spacing: 0) {
            Button {
                expanded.toggle()
            } label: {
                HStack {
                    Text(tr("sidebar.group.types"))
                    Image(systemName: expanded ? "chevron.down" : "chevron.right").imageScale(.small)
                    Spacer(minLength: 0)
                }
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .accessibilityHint(tr(expanded ? "sidebar.action.collapse" : "sidebar.action.expand"))
            .accessibilityIdentifier("types.collapse")
            Button { visibility = true } label: {
                Label(tr("sidebar.action.customizeSections"), systemImage: "slider.horizontal.3")
                    .labelStyle(.iconOnly).frame(minWidth: 44, minHeight: 44)
            }
            .accessibilityIdentifier("types.manage")
            Button { model.presented = .newType } label: {
                Label(tr("sidebar.action.createType"), systemImage: "plus")
                    .labelStyle(.iconOnly).frame(minWidth: 44, minHeight: 44)
            }
            .accessibilityIdentifier("types.create")
        }
        .buttonStyle(.borderless)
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
                Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.tertiary)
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
        Group {
            edit(section)
            Button(tr("command.note.newTypedNote").replacingOccurrences(of: "{type}", with: section.name),
                   systemImage: "square.and.pencil") {
                model.create(type: section.name)
            }
            Button(tr("sidebar.action.moveSectionUp"), systemImage: "arrow.up") {
                model.moveType(section, offset: -1)
            }
            .disabled(visible.first?.id == section.id)
            Button(tr("sidebar.action.moveSectionDown"), systemImage: "arrow.down") {
                model.moveType(section, offset: 1)
            }
            .disabled(visible.last?.id == section.id)
            hide(section)
            if let definition = section.definition {
                Divider()
                Button(definition.note.path, systemImage: "doc.text") { model.open(definition.note) }
                Button(tr("sidebar.action.deleteType"), systemImage: "trash", role: .destructive) {
                    deletion = section
                }
            }
        }
        .disabled(model.busy || model.syncing)
    }

    private func edit(_ section: TypeSection) -> some View {
        Button(tr("menu.edit"), systemImage: "pencil") { editing = section.draft }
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
    @State private var editing: TypeDraft?

    var body: some View {
        Button {
            editing = section.draft
        } label: {
            HStack(spacing: 5) {
                TypeBadge(name: section.name).accessibilityHidden(true)
                Text(section.label).lineLimit(1).font(.headline)
                Image(systemName: "slider.horizontal.3").imageScale(.small).foregroundStyle(.secondary)
            }
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .tint(.primary)
        .accessibilityHint(tr("menu.edit"))
        .accessibilityIdentifier("type.title")
        .defersVaultChange(while: editing != nil)
        .sheet(item: $editing) { TypeEditor(draft: $0) }
    }
}

private struct TypeVisibility: View {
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
                                Label(section.label, systemImage: "pencil")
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
