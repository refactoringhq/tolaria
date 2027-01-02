import SwiftUI

struct InspectorPropertyForm: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var textSize
    let editor: EditorSession
    let field: InspectorField?
    private let suggestedKey: String
    @State private var baseline: InspectorBaseline
    @State private var key: String
    @State private var value: String
    @State private var kind: InspectorKind
    @State private var choosingKind = false
    @State private var deleting = false
    @State private var failed = false
    @State private var failure = "inspector.empty.invalidProperties"
    @State private var originalPreferences: VaultListPreferences?
    @FocusState private var focus: Input?

    private enum Input { case key, value }

    init(
        editor: EditorSession, field: InspectorField?, suggestedKey: String = "", suggestedKind: InspectorKind = .text
    ) {
        self.editor = editor
        self.field = field
        self.suggestedKey = suggestedKey
        _baseline = State(initialValue: InspectorBaseline(editor.note.source))
        _key = State(initialValue: field?.key ?? suggestedKey)
        _value = State(initialValue: field?.text ?? "")
        _kind = State(initialValue: field?.kind ?? suggestedKind)
    }

    var body: some View {
        let conflict = field == nil && !name.isEmpty && !InspectorSnapshot(note: editor.note).canAdd(name)
        Form {
            Section {
                if field == nil { nameInput }
                kindPicker
            } footer: {
                if conflict { Text(tr("workspace.action.nameAlreadyExists")).foregroundStyle(.red) }
            }
            Section {
                valueInput
            } footer: {
                if invalid { Text(tr("inspector.empty.invalidProperties")).foregroundStyle(.red) }
            }
            suggestions
            if field != nil { deleteAction }
        }
        .disabled(!model.canEditAppearance(editor))
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle(field?.displayName ?? tr("inspector.properties.addProperty"))
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden()
        .interactiveDismissDisabled(changed)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button(tr("common.cancel")) { dismiss() }.keyboardShortcut(.cancelAction)
            }
            ToolbarItem(placement: .confirmationAction) {
                Button(tr("common.save")) { save(converted) }
                    .disabled(!canSave || conflict)
                    .accessibilityIdentifier("inspector.save")
            }
        }
        .releaseNoteKeyboard(editor)
        .onAppear {
            if originalPreferences == nil { originalPreferences = model.listPreferences }
        }
        .alert(tr(failure), isPresented: $failed) {
            Button(tr("common.done"), role: .cancel) {}
        }
    }

    private var name: String { key.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var converted: String? { kind.value(value) }

    private var invalid: Bool {
        guard converted == nil else { return false }
        guard kind == .list, focus == .value else { return true }
        return InspectorList.Suggestions(value, multiple: true) == nil
    }

    private var canSave: Bool {
        !name.isEmpty && converted != nil && changed && model.canEditAppearance(editor)
    }

    private var changed: Bool {
        guard let field else { return name != suggestedKey || !value.isEmpty }
        return field.text != value || field.kind != kind
    }

    private var nameInput: some View {
        TextField(tr("inspector.properties.propertyName"), text: $key)
            .focused($focus, equals: .key)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .submitLabel(.next)
            .onSubmit { focus = .value }
            .onChange(of: key) { _, next in
                if !choosingKind { kind = model.listPreferences.suggestedKind(for: next) }
            }
            .accessibilityIdentifier("inspector.key")
    }

    @ViewBuilder private var kindPicker: some View {
        let title = tr("inspector.properties.valueKind")
        let selection = Binding(get: { kind }, set: select)
        let picker = Picker(title, selection: selection) {
            ForEach(InspectorKind.allCases, id: \.self) { option in
                Label(option.label, phosphor: option.icon).tag(option)
            }
        }
        Group {
            if textSize.isAccessibilitySize {
                Menu {
                    picker.pickerStyle(.inline)
                } label: {
                    InspectorValueRow(name: title, expanded: false) {
                        PhosphorMark(kind.mark).foregroundStyle(.tint)
                    } value: {
                        Text(kind.label).foregroundStyle(.libraryDetail)
                    }
                }
            } else {
                picker
            }
        }
        .accessibilityLabel(title)
        .accessibilityValue(kind.label)
        .accessibilityIdentifier("inspector.kind")
    }

    private func select(_ option: InspectorKind) {
        choosingKind = true
        kind = option
        if kind == .boolean {
            focus = nil
            value = String(!["no", "false", "0", "off"].contains(value.lowercased()))
        }
        if kind == .date || kind == .color { focus = nil }
    }

    @ViewBuilder private var valueInput: some View {
        switch kind {
        case .boolean:
            if let field, field.kind == .boolean, field.switchValue == nil, !choosingKind {
                Text(verbatim: field.text).foregroundStyle(.secondary)
            }
            let state = Binding(get: { converted == "true" }, set: { value = String($0) })
            Toggle(tr("inspector.properties.valuePlaceholder"), isOn: state)
        case .date:
            let selected = Binding(get: { InspectorDate.parse(value) ?? Date() }, set: {
                value = InspectorDate.format($0)
                focus = nil
            })
            DatePicker(tr("inspector.properties.pickDate"), selection: selected, displayedComponents: .date)
            valueField.keyboardType(.numbersAndPunctuation)
        case .color:
            InspectorColorInput(hex: $value)
            valueField
        case .url:
            valueField.keyboardType(.URL).textContentType(.URL)
        case .number:
            valueField.keyboardType(.numbersAndPunctuation)
        default:
            valueField
        }
    }

    private var valueField: some View {
        TextField(tr("inspector.properties.valuePlaceholder"), text: $value, axis: .vertical)
            .textInputAutocapitalization(kind == .text ? .sentences : .never)
            .autocorrectionDisabled(kind != .text)
            .lineLimit(1...8)
            .focused($focus, equals: .value)
            .accessibilityIdentifier("inspector.value")
    }

    @ViewBuilder private var suggestions: some View {
        if kind == .status || kind == .list {
            let options = suggestionsForKind()
            if !options.isEmpty {
                Section(kind.label) {
                    ForEach(options, id: \.self) { suggestion in
                        Button(suggestion) {
                            value = kind == .list ? InspectorList.completing(value, with: suggestion) : suggestion
                        }
                    }
                }
            }
        }
    }

    private func suggestionsForKind() -> [String] {
        let notes = model.library.notes
        if kind == .status && NoteHeader.canonical(name) == "status" {
            let type = model.typeCatalog[editor.note.type]?.definition?.note
            return InspectorSchema.statusChoices(current: field?.text ?? "", definition: type, notes: notes)
        }
        if kind == .status {
            let statuses = notes.map { $0.field(name) ?? $0.status }
            return Array(Set(statuses).filter { !$0.isEmpty }.sorted().prefix(12))
        }
        let query = InspectorList.Suggestions(value, multiple: true)
        return query?.values(for: name, in: notes) ?? []
    }

    private var deleteAction: some View {
        Section {
            Button(tr("inspector.properties.deleteProperty"), role: .destructive) { deleting = true }
                .confirmationDialog(tr("inspector.properties.deleteProperty"), isPresented: $deleting) {
                    Button(tr("common.remove"), role: .destructive) { save(nil) }
                } message: { Text(name) }
                .disabled(model.syncing)
        }
    }

    private func submit(_ request: VaultRevisionRequest, in vault: Vault) {
        let expected = baseline
        model.perform("mobile.native.historyConflict") {
            try await model.applyOperation {
                guard model.active?.id == vault.id, model.editor === editor, expected.matches(editor.source) else {
                    throw WorkspaceFileError.externalChange
                }
                return .revision(request)
            }
            dismiss()
        }
    }

    private func revision(for text: String) throws -> VaultRevisionRequest? {
        let preferences = originalPreferences ?? model.listPreferences
        let edit = PropertyDisplayEdit(key: name, kind: kind)
        guard field == nil || NoteHeader.canonical(name) == "title" || edit.changes(preferences) else { return nil }
        let request = try VaultRevisionRequest.property(editor.currentNote(), key: name, to: text,
                                                        kind: kind, preferences: preferences)
        return request.title == nil && request.displayChange == nil ? nil : request
    }

    private func save(_ text: String?) {
        guard model.canEditAppearance(editor), let vault = model.active else { return }
        guard editor.finishComposition(), baseline.matches(editor.source) else {
            failure = "mobile.native.staleInspector"
            failed = true
            return
        }
        do {
            if let text, let request = try revision(for: text) {
                submit(request, in: vault)
                return
            }
            try editor.change(name, to: text, kind: kind)
            dismiss()
        } catch {
            failure = error is NotePropertyError ? "inspector.empty.invalidProperties" : "mobile.settings.saveFailed"
            failed = true
        }
    }
}

private struct InspectorColorInput: View {
    @Binding var hex: String

    var body: some View {
        ColorPicker(tr("customize.color"), selection: Binding(get: { selected }, set: assign), supportsOpacity: false)
    }

    private var selected: Color {
        InspectorSwatch.color(hex) ?? .accentColor
    }

    private func assign(_ color: Color) {
        var red: CGFloat = 0
        var green: CGFloat = 0
        var blue: CGFloat = 0
        guard UIColor(color).getRed(&red, green: &green, blue: &blue, alpha: nil) else { return }
        hex = "#" + [red, green, blue].map {
            String(format: "%02X", Int((min(max($0, 0), 1) * 255).rounded()))
        }.joined()
    }
}
